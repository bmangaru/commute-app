import MapKit
import UIKit

/// Apple Maps search for Commute (round 24):
/// - suggestions as you type, the same ones Apple Maps shows, including "Search Nearby"
/// - turning a suggestion into places (one place, or every nearby location of a store)
/// - Apple's own place card (hours, phone, photos, rating) with Commute's Start trip / Save buttons
@MainActor
final class PlaceSearch: NSObject, MKLocalSearchCompleterDelegate {
  static let shared = PlaceSearch()

  private let completer = MKLocalSearchCompleter()
  private var waiting: [() -> Void] = []
  private var lastFragment = ""
  private(set) var suggestions: [MKLocalSearchCompletion] = []
  /// Places found recently, so the place card can open the exact one you tapped.
  private var cache: [String: MKMapItem] = [:]

  override init() {
    super.init()
    completer.delegate = self
    completer.resultTypes = [.pointOfInterest, .address, .query]
  }

  // MARK: Suggestions

  func suggest(_ fragment: String, near: CLLocationCoordinate2D) async -> [[String: Any]] {
    completer.region = MKCoordinateRegion(center: near, latitudinalMeters: 50_000, longitudinalMeters: 50_000)
    if fragment != lastFragment || completer.isSearching {
      lastFragment = fragment
      await withCheckedContinuation { (cont: CheckedContinuation<Void, Never>) in
        var finished = false
        let finish = {
          if finished { return }
          finished = true
          cont.resume()
        }
        waiting.append(finish)
        completer.queryFragment = fragment
        // Never wait forever: Apple sometimes doesn't answer a fragment it already had.
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { finish() }
      }
    }
    return suggestions.prefix(15).enumerated().map { i, s -> [String: Any] in
      [
        "index": i,
        "title": s.title,
        "subtitle": s.subtitle,
        // "Lowe's · Search Nearby" style rows have no address under them.
        "kind": PlaceSearch.isQuery(s) ? "query" : "place",
      ]
    }
  }

  nonisolated func completerDidUpdateResults(_ c: MKLocalSearchCompleter) {
    let results = c.results
    Task { @MainActor in
      self.suggestions = results
      self.wake()
    }
  }

  nonisolated func completer(_ c: MKLocalSearchCompleter, didFailWithError error: Error) {
    Task { @MainActor in self.wake() }
  }

  private func wake() {
    let w = waiting
    waiting = []
    w.forEach { $0() }
  }

  static func isQuery(_ s: MKLocalSearchCompletion) -> Bool {
    let sub = s.subtitle.trimmingCharacters(in: .whitespaces)
    return sub.isEmpty || sub.localizedCaseInsensitiveContains("search nearby")
  }

  // MARK: Places

  /// The places for a suggestion (matched by its title, in case the list changed since),
  /// or for plain text when there's no suggestion.
  func resolve(title: String, subtitle: String, near: CLLocationCoordinate2D) async throws -> [[String: Any]] {
    let match = suggestions.first { $0.title == title && $0.subtitle == subtitle }
    let request: MKLocalSearch.Request
    if let match {
      request = MKLocalSearch.Request(completion: match)
    } else {
      request = MKLocalSearch.Request()
      request.naturalLanguageQuery = title
    }
    request.region = MKCoordinateRegion(center: near, latitudinalMeters: 50_000, longitudinalMeters: 50_000)
    request.resultTypes = [.pointOfInterest, .address]
    let response = try await MKLocalSearch(request: request).start()
    return response.mapItems.prefix(25).map { describe($0) }
  }

  /// Plain text search (the keyboard's search key, and older callers).
  func search(_ text: String, near: CLLocationCoordinate2D) async throws -> [[String: Any]] {
    try await resolve(title: text, subtitle: "\u{0}", near: near)
  }

  func describe(_ item: MKMapItem) -> [String: Any] {
    if cache.count > 400 { cache.removeAll() }
    let key = UUID().uuidString
    cache[key] = item
    let c = item.placemark.coordinate
    var out: [String: Any] = [
      "key": key,
      "name": item.name ?? "",
      "address": item.placemark.title ?? "",
      "latitude": c.latitude,
      "longitude": c.longitude,
    ]
    if let cat = item.pointOfInterestCategory { out["category"] = cat.rawValue }
    if let phone = item.phoneNumber { out["phone"] = phone }
    if let url = item.url { out["url"] = url.absoluteString }
    return out
  }

  /// Finds a place again from its name and spot (for recents and saved places).
  func find(name: String, near: CLLocationCoordinate2D) async -> MKMapItem? {
    let request = MKLocalSearch.Request()
    request.naturalLanguageQuery = name
    request.region = MKCoordinateRegion(center: near, latitudinalMeters: 3_000, longitudinalMeters: 3_000)
    guard let items = try? await MKLocalSearch(request: request).start().mapItems, !items.isEmpty else { return nil }
    let here = CLLocation(latitude: near.latitude, longitude: near.longitude)
    let nearest = items.min {
      here.distance(from: CLLocation(latitude: $0.placemark.coordinate.latitude, longitude: $0.placemark.coordinate.longitude))
        < here.distance(from: CLLocation(latitude: $1.placemark.coordinate.latitude, longitude: $1.placemark.coordinate.longitude))
    }
    return nearest
  }

  // MARK: Apple's place card

  /// Shows Apple's place card. Resolves "trip", "save", "close", or "unavailable" (before iOS 18).
  func showCard(key: String?, name: String, near: CLLocationCoordinate2D, done: @escaping (String) -> Void) async {
    guard #available(iOS 18.0, *) else { return done("unavailable") }
    var item = key.flatMap { cache[$0] }
    if item == nil { item = await find(name: name, near: near) }
    guard let item, let top = PlaceSearch.topViewController() else { return done("unavailable") }

    let card = PlaceCardController(item: item, done: done)
    card.modalPresentationStyle = .pageSheet
    if let sheet = card.sheetPresentationController {
      sheet.detents = [.medium(), .large()]
      sheet.prefersGrabberVisible = true
      sheet.preferredCornerRadius = 24
    }
    card.presentationController?.delegate = card
    top.present(card, animated: true)
  }

  static func topViewController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let window = scenes.flatMap { $0.windows }.first { $0.isKeyWindow } ?? scenes.first?.windows.first
    var top = window?.rootViewController
    while let next = top?.presentedViewController { top = next }
    return top
  }
}

/// Apple's place card, with Commute's two buttons above it.
@available(iOS 18.0, *)
final class PlaceCardController: UIViewController, MKMapItemDetailViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
  private let item: MKMapItem
  private let done: (String) -> Void
  private var finished = false

  init(item: MKMapItem, done: @escaping (String) -> Void) {
    self.item = item
    self.done = done
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) { fatalError("not used") }

  private static let bg = UIColor(red: 0.055, green: 0.067, blue: 0.086, alpha: 1) // #0E1116
  private static let blue = UIColor(red: 0.353, green: 0.663, blue: 1, alpha: 1) // #5AA9FF

  override func viewDidLoad() {
    super.viewDidLoad()
    overrideUserInterfaceStyle = .dark
    view.backgroundColor = PlaceCardController.bg

    let trip = button("Start trip", symbol: "car.fill", filled: true) { [weak self] in self?.finish("trip") }
    let save = button("Save as place", symbol: "plus", filled: false) { [weak self] in self?.finish("save") }
    let bar = UIStackView(arrangedSubviews: [trip, save])
    bar.axis = .horizontal
    bar.spacing = 10
    bar.distribution = .fillEqually
    bar.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(bar)

    let detail = MKMapItemDetailViewController(mapItem: item, displaysMap: false)
    detail.delegate = self
    addChild(detail)
    detail.view.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(detail.view)
    detail.didMove(toParent: self)

    NSLayoutConstraint.activate([
      bar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 20),
      bar.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
      bar.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),
      bar.heightAnchor.constraint(equalToConstant: 50),
      detail.view.topAnchor.constraint(equalTo: bar.bottomAnchor, constant: 6),
      detail.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      detail.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      detail.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
    ])
  }

  private func button(_ title: String, symbol: String, filled: Bool, action: @escaping () -> Void) -> UIButton {
    var cfg = filled ? UIButton.Configuration.filled() : UIButton.Configuration.gray()
    cfg.title = title
    cfg.image = UIImage(systemName: symbol)
    cfg.imagePadding = 8
    cfg.cornerStyle = .large
    if filled {
      cfg.baseBackgroundColor = PlaceCardController.blue
      cfg.baseForegroundColor = PlaceCardController.bg
    } else {
      cfg.baseForegroundColor = .white
    }
    return UIButton(configuration: cfg, primaryAction: UIAction { _ in
      UIImpactFeedbackGenerator(style: .light).impactOccurred()
      action()
    })
  }

  private func finish(_ action: String) {
    if finished { return }
    finished = true
    dismiss(animated: true) { self.done(action) }
  }

  func mapItemDetailViewControllerDidFinish(_ detailViewController: MKMapItemDetailViewController) {
    finish("close")
  }

  // Swiped the card down.
  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    if finished { return }
    finished = true
    done("close")
  }
}
