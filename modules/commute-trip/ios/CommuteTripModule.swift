import ActivityKit
import CoreLocation
import ExpoModulesCore
import Foundation
import MapKit

/// Same shape as TripActivityAttributes in targets/trip-widget/_shared/TripShared.swift.
/// iOS matches the two by name, so keep them identical.
@available(iOS 16.1, *)
struct TripActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    /// When you'll get there, as a clock time.
    var eta: Date
    /// "Light", "Moderate" or "Heavy", its colour as hex, and the delay in minutes.
    var trafficLabel: String
    var trafficHex: String
    var delayMin: Int
    /// "Texted Mom & Dad", or "" when no start text was sent.
    var textedLine: String
    /// You're within your "I'm at a place" distance of the destination.
    var arrived: Bool
    /// "Tap to text “I am at school”"
    var arrivedLine: String
    /// Road miles left (shown on the card) and the whole drive's road miles.
    var milesLeft: Double
    var totalMiles: Double
    /// Round 26: how far along you are, 0–1, from straight-line distance now vs. at the start
    /// (like against like, so it starts empty and fills as you get closer).
    var progress: Double
    /// When you got there.
    var arrivedAt: Date?
    /// The place's icon (SF Symbol) and colours, like its circle in "Your places".
    var symbol: String
    var colorHex: String
    var deepHex: String
  }

  var destination: String
  var placeId: String
}

/// The trip on the Lock Screen (Live Activity), kept up to date by following the drive.
public class CommuteTripModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CommuteTrip")

    /// Fires when you get within your "I'm at a place" distance of the destination.
    Events("onTripArrived")

    OnCreate {
      DispatchQueue.main.async {
        TripTracker.shared.onArrived = { [weak self] in self?.sendEvent("onTripArrived", [:]) }
      }
    }

    /// Starts the card and following the drive. Call it from Start, while Commute is on screen:
    /// that's what lets iOS keep the location coming in the background with only "While Using".
    AsyncFunction("start") { (cfg: [String: Any]) in
      TripTracker.shared.start(cfg)
    }.runOnQueue(.main)

    /// Changes the "Texted Mom & Dad…" line (a text sent from the trip screen).
    AsyncFunction("setTexted") { (line: String) in
      TripTracker.shared.setTexted(line)
    }.runOnQueue(.main)

    /// Ends the card and stops following the drive.
    // Round 26: the trip screen hands the card its own arrival time, so both always match.
    AsyncFunction("setEta") { (etaMs: Double, delayMin: Int, label: String, hex: String) in
      DispatchQueue.main.async {
        TripTracker.shared.setEta(Date(timeIntervalSince1970: etaMs / 1000), delayMin: delayMin, label: label, hex: hex)
      }
    }

    AsyncFunction("end") { () in
      TripTracker.shared.end()
    }.runOnQueue(.main)

    /// The arrival text waiting to be sent, and whether you've arrived.
    Function("read") { () -> [String: Any] in
      let store = UserDefaults(suiteName: "group.com.brianmangaru.music") ?? .standard
      return [
        "arrivedMessage": store.string(forKey: "commute.trip.arrivedMessage") ?? "",
        "arrived": store.bool(forKey: "commute.trip.arrived"),
      ]
    }

    Function("isEnabled") { () -> Bool in
      if #available(iOS 16.2, *) { return ActivityAuthorizationInfo().areActivitiesEnabled }
      return false
    }
  }
}

/// Follows one trip at a time. Runs on the main thread.
final class TripTracker: NSObject, CLLocationManagerDelegate {
  static let shared = TripTracker()

  var onArrived: (() -> Void)?

  private let store = UserDefaults(suiteName: "group.com.brianmangaru.music") ?? .standard
  private let manager = CLLocationManager()
  private var destination: CLLocation?
  private var radiusMeters: Double = 1609
  private var deadline = Date.distantFuture
  private var lastRefresh = Date.distantPast
  private var refreshing = false
  /// Where you were last seen, and a once-a-minute check, so the arrival time keeps
  /// updating even when you're stopped (no new location comes while you sit still).
  private var lastSeen: CLLocationCoordinate2D?
  private var ticker: Timer?
  private var destinationName = ""
  private var placeId = ""
  private var state: [String: Any] = [:]
  /// Straight-line miles to the destination at the first location fix (for progress).
  private var startCrow: Double?
  /// Road miles ÷ straight-line miles, from the last route: turns straight-line distance
  /// into road miles between route checks.
  private var roadFactor = 1.3
  private var lastPush = Date.distantPast

  override init() {
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
    manager.distanceFilter = 30
    manager.activityType = .automotiveNavigation
    manager.pausesLocationUpdatesAutomatically = false
  }

  // MARK: Start, update, end

  func start(_ cfg: [String: Any]) {
    end()
    let num = { (k: String) in (cfg[k] as? NSNumber)?.doubleValue }
    guard let lat = num("latitude"), let lng = num("longitude") else { return }
    destination = CLLocation(latitude: lat, longitude: lng)
    radiusMeters = max(0.1, num("radiusMiles") ?? 1) * 1609.34
    destinationName = cfg["destination"] as? String ?? "Trip"
    placeId = cfg["placeId"] as? String ?? ""
    let eta = Date(timeIntervalSince1970: (num("etaMs") ?? Date().timeIntervalSince1970 * 1000) / 1000)
    state = [
      "eta": eta,
      "trafficLabel": cfg["trafficLabel"] as? String ?? "",
      "trafficHex": cfg["trafficHex"] as? String ?? "#5FD47E",
      "delayMin": Int(num("delayMin") ?? 0),
      "textedLine": cfg["textedLine"] as? String ?? "",
      "arrived": false,
      "arrivedLine": cfg["arrivedLine"] as? String ?? "",
      "milesLeft": num("totalMiles") ?? 0,
      "totalMiles": num("totalMiles") ?? 0,
      "progress": 0.0,
      "symbol": cfg["symbol"] as? String ?? "mappin",
      "colorHex": cfg["colorHex"] as? String ?? "#5AA9FF",
      "deepHex": cfg["deepHex"] as? String ?? "#16324F",
    ]
    startCrow = nil
    roadFactor = 1.3
    lastPush = .distantPast
    store.set(cfg["arrivedMessage"] as? String ?? "", forKey: "commute.trip.arrivedMessage")
    store.set(false, forKey: "commute.trip.arrived")
    // Safety stop: 3 hours after Start, or 30 minutes past the arrival time, whichever is first.
    deadline = min(Date().addingTimeInterval(3 * 3600), eta.addingTimeInterval(30 * 60))
    lastRefresh = Date()

    if #available(iOS 16.2, *), ActivityAuthorizationInfo().areActivitiesEnabled {
      _ = try? Activity.request(
        attributes: TripActivityAttributes(destination: destinationName, placeId: placeId),
        content: ActivityContent(state: content(), staleDate: deadline),
        pushType: nil
      )
    }

    // Keep the location coming while Waze is in front. Allowed with "While Using" because it
    // starts now, from the open app; iOS shows the blue location pill the whole time.
    let modes = Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []
    if modes.contains("location") {
      manager.allowsBackgroundLocationUpdates = true
      manager.showsBackgroundLocationIndicator = true
    }
    manager.startUpdatingLocation()
    ticker?.invalidate()
    ticker = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in
      guard let self, let dest = self.destination, !self.refreshing,
            Date().timeIntervalSince(self.lastRefresh) >= 120,
            let from = self.lastSeen ?? self.manager.location?.coordinate else { return }
      self.refresh(from: from, to: dest.coordinate)
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + deadline.timeIntervalSinceNow + 1) { [weak self] in
      guard let self = self, Date() >= self.deadline else { return }
      self.end()
    }
  }

  func setEta(_ eta: Date, delayMin: Int, label: String, hex: String) {
    guard destination != nil, !(state["arrived"] as? Bool ?? false) else { return }
    state["eta"] = eta
    state["delayMin"] = delayMin
    state["trafficLabel"] = label
    state["trafficHex"] = hex
    // The app just checked the route, so the card's own check can wait.
    lastRefresh = Date()
    push()
  }

  func setTexted(_ line: String) {
    state["textedLine"] = line
    push()
  }

  func end() {
    stopFollowing()
    deadline = .distantFuture
    store.set(false, forKey: "commute.trip.arrived")
    if #available(iOS 16.2, *) {
      for activity in Activity<TripActivityAttributes>.activities {
        Task { await activity.end(nil, dismissalPolicy: .immediate) }
      }
    }
  }

  // MARK: Following the drive

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let loc = locations.last, loc.horizontalAccuracy >= 0, let dest = destination else { return }
    lastSeen = loc.coordinate
    if Date() >= deadline {
      end()
      return
    }
    // 1. Arrived: within your "I'm at a place" distance.
    let meters = loc.distance(from: dest)
    if meters <= radiusMeters {
      arrive()
      return
    }
    // 2. Progress and road miles left, from how far you are now vs. at the start.
    let crow = meters / 1609.34
    if startCrow == nil {
      startCrow = max(crow, 0.05)
      if let road = state["totalMiles"] as? Double, road > 0 { roadFactor = max(1, road / max(crow, 0.05)) }
    }
    let progress = max(state["progress"] as? Double ?? 0, min(1, max(0, 1 - crow / (startCrow ?? crow))))
    let roadLeft = crow * roadFactor
    let oldProgress = state["progress"] as? Double ?? 0
    let oldLeft = state["milesLeft"] as? Double ?? 0
    state["progress"] = progress
    state["milesLeft"] = roadLeft
    // Update the card when something visible moved (a tenth of a mile, or 3% of the bar),
    // at most every 10 seconds.
    if (abs(oldLeft - roadLeft) >= 0.1 || progress - oldProgress >= 0.03), Date().timeIntervalSince(lastPush) >= 10 {
      push()
    }
    // 3. Arrival time, miles left and traffic, at most every 2 minutes.
    if !refreshing, Date().timeIntervalSince(lastRefresh) >= 120 {
      refresh(from: loc.coordinate, to: dest.coordinate)
    }
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}

  private func arrive() {
    stopFollowing()
    state["arrived"] = true
    state["arrivedAt"] = Date()
    state["milesLeft"] = 0.0
    state["progress"] = 1.0
    store.set(true, forKey: "commute.trip.arrived")
    // The card stays 15 minutes for the arrival text, then goes away by itself.
    if #available(iOS 16.2, *) {
      let c = content()
      for activity in Activity<TripActivityAttributes>.activities {
        Task { await activity.end(ActivityContent(state: c, staleDate: nil), dismissalPolicy: .after(Date().addingTimeInterval(15 * 60))) }
      }
    }
    onArrived?()
  }

  private func refresh(from: CLLocationCoordinate2D, to: CLLocationCoordinate2D) {
    refreshing = true
    lastRefresh = Date()
    Task { @MainActor in
      defer { self.refreshing = false }
      // No signal? Keep the old time; the countdown keeps running on its own.
      guard let now = try? await Self.route(from: from, to: to, departing: Date()) else { return }
      let seconds = now.expectedTravelTime
      let eta = Date().addingTimeInterval(seconds)
      self.state["eta"] = eta
      // Road miles from here, and how much longer the road is than a straight line.
      let roadMiles = now.distance / 1609.34
      self.state["milesLeft"] = roadMiles
      let crowNow = CLLocation(latitude: from.latitude, longitude: from.longitude)
        .distance(from: CLLocation(latitude: to.latitude, longitude: to.longitude)) / 1609.34
      if crowNow > 0.05 { self.roadFactor = max(1, roadMiles / crowNow) }
      if (self.state["totalMiles"] as? Double ?? 0) <= 0 { self.state["totalMiles"] = roadMiles }
      self.deadline = min(self.deadline, eta.addingTimeInterval(30 * 60))
      // Same trip at 3 AM ≈ no traffic. The difference is the delay (same rule as the app).
      if let quiet = try? await Self.route(from: from, to: to, departing: Self.nextQuietTime()) {
        let typical = quiet.expectedTravelTime
        let delay = max(0, Int(((seconds - typical) / 60).rounded()))
        let ratio = seconds / max(1, typical)
        let (label, hex): (String, String) =
          ratio < 1.1 || delay < 3 ? ("Light", "#5FD47E") : ratio < 1.3 ? ("Moderate", "#FFE08A") : ("Heavy", "#FF8A80")
        self.state["trafficLabel"] = label
        self.state["trafficHex"] = hex
        self.state["delayMin"] = delay
      }
      self.push()
    }
  }

  private func stopFollowing() {
    ticker?.invalidate()
    ticker = nil
    manager.stopUpdatingLocation()
    manager.allowsBackgroundLocationUpdates = false
  }

  // MARK: The card

  @available(iOS 16.1, *)
  private func content() -> TripActivityAttributes.ContentState {
    TripActivityAttributes.ContentState(
      eta: state["eta"] as? Date ?? Date(),
      trafficLabel: state["trafficLabel"] as? String ?? "",
      trafficHex: state["trafficHex"] as? String ?? "#5FD47E",
      delayMin: state["delayMin"] as? Int ?? 0,
      textedLine: state["textedLine"] as? String ?? "",
      arrived: state["arrived"] as? Bool ?? false,
      arrivedLine: state["arrivedLine"] as? String ?? "",
      milesLeft: state["milesLeft"] as? Double ?? 0,
      totalMiles: state["totalMiles"] as? Double ?? 0,
      progress: state["progress"] as? Double ?? 0,
      arrivedAt: state["arrivedAt"] as? Date,
      symbol: state["symbol"] as? String ?? "mappin",
      colorHex: state["colorHex"] as? String ?? "#5AA9FF",
      deepHex: state["deepHex"] as? String ?? "#16324F"
    )
  }

  private func push() {
    lastPush = Date()
    guard #available(iOS 16.2, *) else { return }
    let c = content()
    let stale: Date? = deadline == .distantFuture ? nil : deadline
    for activity in Activity<TripActivityAttributes>.activities where activity.activityState == .active {
      Task { await activity.update(ActivityContent(state: c, staleDate: stale)) }
    }
  }

  // MARK: Routes (same as CommuteRouteModule)

  private static func route(from: CLLocationCoordinate2D, to: CLLocationCoordinate2D, departing: Date) async throws -> MKRoute {
    let request = MKDirections.Request()
    request.source = MKMapItem(placemark: MKPlacemark(coordinate: from))
    request.destination = MKMapItem(placemark: MKPlacemark(coordinate: to))
    request.transportType = .automobile
    request.departureDate = departing
    let response = try await MKDirections(request: request).calculate()
    guard let route = response.routes.first else { throw NSError(domain: "CommuteTrip", code: 1) }
    return route
  }

  /// The next 3 AM, when the roads are empty.
  private static func nextQuietTime() -> Date {
    let cal = Calendar.current
    var c = cal.dateComponents([.year, .month, .day], from: Date())
    c.hour = 3
    let today = cal.date(from: c) ?? Date()
    return today > Date() ? today : cal.date(byAdding: .day, value: 1, to: today) ?? today
  }
}
