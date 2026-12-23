import ExpoModulesCore
import MapKit
import MediaPlayer
import UIKit
import WeatherKit

/// Apple-only data for Commute:
/// - getDriveRoute: drive time leaving now (live traffic), the usual time with light
///   traffic (for "+N min"), and the route line
/// - searchPlaces / searchSuggest / searchResolve / showPlaceCard: Apple Maps search and place cards (PlaceSearch.swift)
/// - getWeather: Apple Weather now, the next 12 hours and the next 3 days
/// - music*: plays a playlist from the iPhone's own music library with a no-repeat shuffle
public class CommuteRouteModule: Module {
  // Music state
  private var musicPlaylist: String?
  private var musicOrder: [String] = []
  private var musicPositions: [String: Int] = [:]
  private var musicObservers: [NSObjectProtocol] = []

  public func definition() -> ModuleDefinition {
    Name("CommuteRoute")

    Events("onMusicChange")

    OnStartObserving {
      DispatchQueue.main.async { self.startMusicObserving() }
    }

    OnStopObserving {
      DispatchQueue.main.async { self.stopMusicObserving() }
    }

    // ---------------- Music ----------------

    AsyncFunction("musicAuthorize") { () async -> String in
      let status: MPMediaLibraryAuthorizationStatus = await withCheckedContinuation { cont in
        MPMediaLibrary.requestAuthorization { cont.resume(returning: $0) }
      }
      switch status {
      case .authorized: return "authorized"
      case .denied: return "denied"
      case .restricted: return "restricted"
      default: return "notDetermined"
      }
    }

    Function("musicPlaylists") { () -> [String] in
      guard MPMediaLibrary.authorizationStatus() == .authorized else { return [] }
      let lists = (MPMediaQuery.playlists().collections as? [MPMediaPlaylist]) ?? []
      return lists.compactMap { $0.name }.filter { !$0.isEmpty }
    }

    /// Plays the playlist, continuing the saved shuffle order. restart = start a fresh shuffle.
    /// Resolves once the music is actually playing (or after a few seconds of trying).
    AsyncFunction("musicPlay") { (playlist: String, restart: Bool, promise: Promise) in
      do {
        try self.play(playlist: playlist, restart: restart)
      } catch {
        promise.reject("ERR_MUSIC", error.localizedDescription)
        return
      }
      self.startPlayback {
        promise.resolve(self.musicState(includeArtwork: true))
      }
    }.runOnQueue(.main)

    AsyncFunction("musicControl") { (action: String) -> [String: Any] in
      let player = MPMusicPlayerController.systemMusicPlayer
      switch action {
      case "pause": player.pause()
      case "resume": player.play()
      case "next": player.skipToNextItem()
      case "previous":
        if player.currentPlaybackTime > 5 { player.skipToBeginning() } else { player.skipToPreviousItem() }
      default: break
      }
      return self.musicState(includeArtwork: false)
    }.runOnQueue(.main)

    AsyncFunction("musicState") { (includeArtwork: Bool) -> [String: Any] in
      return self.musicState(includeArtwork: includeArtwork)
    }.runOnQueue(.main)

    AsyncFunction("getDriveRoute") { (fromLat: Double, fromLng: Double, toLat: Double, toLng: Double) async throws -> [String: Any] in
      let from = CLLocationCoordinate2D(latitude: fromLat, longitude: fromLng)
      let to = CLLocationCoordinate2D(latitude: toLat, longitude: toLng)
      let route = try await CommuteRouteModule.route(from: from, to: to, departing: Date())

      let count = route.polyline.pointCount
      var coords = [CLLocationCoordinate2D](repeating: kCLLocationCoordinate2DInvalid, count: count)
      route.polyline.getCoordinates(&coords, range: NSRange(location: 0, length: count))

      // Keep every point Apple gives (up to 6,000), so the line follows each turn and street
      // up close. Thinning it to a few hundred made the line cut across yards while driving.
      let step = max(1, count / 6000)
      var points: [[String: Double]] = []
      var i = 0
      while i < count {
        points.append(["latitude": coords[i].latitude, "longitude": coords[i].longitude])
        i += step
      }
      if let last = coords.last, count > 0, (count - 1) % step != 0 {
        points.append(["latitude": last.latitude, "longitude": last.longitude])
      }

      var result: [String: Any] = [
        "seconds": route.expectedTravelTime,
        "meters": route.distance,
        "coordinates": points,
      ]
      // Same trip at 3 AM ≈ the drive with no traffic. The difference is the traffic delay.
      if let quiet = try? await CommuteRouteModule.route(from: from, to: to, departing: CommuteRouteModule.nextQuietTime()) {
        result["typicalSeconds"] = quiet.expectedTravelTime
      }
      return result
    }

    // Round 28: iCloud backup (ICloudBackup.swift).
    Function("icloudIsOn") { () -> Bool in ICloudBackup.isOn }
    AsyncFunction("icloudSave") { (text: String) throws -> Double in try ICloudBackup.save(text) }
    AsyncFunction("icloudLoad") { () -> [String: Any]? in ICloudBackup.load() }

    AsyncFunction("searchPlaces") { (query: String, lat: Double, lng: Double) async throws -> [[String: Any]] in
      try await PlaceSearch.shared.search(query, near: CLLocationCoordinate2D(latitude: lat, longitude: lng))
    }

    // Round 24: Apple Maps suggestions as you type, including "Search Nearby" rows.
    AsyncFunction("searchSuggest") { (fragment: String, lat: Double, lng: Double) async -> [String: Any] in
      let items = await PlaceSearch.shared.suggest(fragment, near: CLLocationCoordinate2D(latitude: lat, longitude: lng))
      return ["query": fragment, "items": items]
    }

    // The places behind a suggestion: one place, or every nearby location for "Search Nearby".
    AsyncFunction("searchResolve") { (title: String, subtitle: String, lat: Double, lng: Double) async throws -> [[String: Any]] in
      try await PlaceSearch.shared.resolve(title: title, subtitle: subtitle, near: CLLocationCoordinate2D(latitude: lat, longitude: lng))
    }

    // Apple's place card (iOS 18+) with Start trip / Save as place. Resolves "trip", "save", "close" or "unavailable".
    AsyncFunction("showPlaceCard") { (key: String?, name: String, lat: Double, lng: Double, promise: Promise) in
      Task { @MainActor in
        await PlaceSearch.shared.showCard(key: key, name: name, near: CLLocationCoordinate2D(latitude: lat, longitude: lng)) { action in
          promise.resolve(action)
        }
      }
    }

    AsyncFunction("getWeather") { (lat: Double, lng: Double) async throws -> [String: Any] in
      guard #available(iOS 16.0, *) else {
        throw NSError(domain: "CommuteRoute", code: 1, userInfo: [NSLocalizedDescriptionKey: "Weather needs iOS 16"])
      }
      let service = WeatherService.shared
      let weather = try await service.weather(for: CLLocation(latitude: lat, longitude: lng))
      let current = weather.currentWeather

      let now = Date()
      let hourly: [[String: Any]] = weather.hourlyForecast.forecast
        .filter { $0.date > now.addingTimeInterval(-3600) }
        .prefix(24)
        .map { hour in
          [
            "time": hour.date.timeIntervalSince1970 * 1000,
            "tempF": hour.temperature.converted(to: .fahrenheit).value,
            "condition": hour.condition.description,
            "precip": CommuteRouteModule.precipName(hour.precipitation),
            "chance": hour.precipitationChance,
            "isDaylight": hour.isDaylight,
            "windMph": hour.wind.speed.converted(to: .milesPerHour).value,
            "gustMph": hour.wind.gust?.converted(to: .milesPerHour).value ?? 0,
            // Where the wind comes from, in degrees (0 = from the north) and as N / NE / E ...
            "windDeg": hour.wind.direction.converted(to: .degrees).value,
            "windDir": hour.wind.compassDirection.abbreviation,
          ]
        }

      // Round 27/28: every hour for 10 days, starting at midnight today (so today's chart covers
      // the hours that already passed too). Falls back to the regular forecast if this ask fails.
      let startOfDay = Calendar.current.startOfDay(for: now)
      let fullDays = try? await service.weather(
        for: CLLocation(latitude: lat, longitude: lng),
        including: .hourly(startDate: startOfDay, endDate: startOfDay.addingTimeInterval(10 * 86400))
      )
      let allHours: [[String: Any]] = (fullDays?.forecast ?? weather.hourlyForecast.forecast)
        .prefix(240)
        .map { hour in
          [
            "time": hour.date.timeIntervalSince1970 * 1000,
            "tempF": hour.temperature.converted(to: .fahrenheit).value,
            "feelsF": hour.apparentTemperature.converted(to: .fahrenheit).value,
            "condition": hour.condition.description,
            "precip": CommuteRouteModule.precipName(hour.precipitation),
            "chance": hour.precipitationChance,
            "isDaylight": hour.isDaylight,
            "windMph": hour.wind.speed.converted(to: .milesPerHour).value,
          ]
        }

      let daily: [[String: Any]] = weather.dailyForecast.forecast.prefix(10).map { day in
        [
          "date": day.date.timeIntervalSince1970 * 1000,
          "highF": day.highTemperature.converted(to: .fahrenheit).value,
          "lowF": day.lowTemperature.converted(to: .fahrenheit).value,
          "condition": day.condition.description,
          "precip": CommuteRouteModule.precipName(day.precipitation),
          "chance": day.precipitationChance,
          "windMph": day.wind.speed.converted(to: .milesPerHour).value,
          "windDir": day.wind.compassDirection.abbreviation,
        ]
      }

      var result: [String: Any] = [
        "temperatureF": current.temperature.converted(to: .fahrenheit).value,
        "feelsLikeF": current.apparentTemperature.converted(to: .fahrenheit).value,
        "windMph": current.wind.speed.converted(to: .milesPerHour).value,
        "condition": current.condition.description,
        "isDaylight": current.isDaylight,
        "hourly": hourly,
        "daily": daily,
        "allHours": allHours,
        // Official warnings (National Weather Service in the US), with a link to the full details.
        "alerts": (weather.weatherAlerts ?? []).map { alert -> [String: Any] in
          [
            "summary": alert.summary,
            "source": alert.source,
            "region": alert.region ?? "",
            "severity": String(describing: alert.severity),
            "url": alert.detailsURL.absoluteString,
          ]
        },
      ]

      // Apple requires showing its Weather mark and a link to its data sources.
      if let attribution = try? await service.attribution {
        result["attributionLogo"] = attribution.combinedMarkDarkURL.absoluteString
        result["attributionUrl"] = attribution.legalPageURL.absoluteString
      }
      return result
    }
  }

  // ---------------- Music helpers ----------------

  /// Shared with your other apps (App Group), so the no-repeat shuffle is one list across all of
  /// them: songs heard in Commute won't come up again in the fitness app, and the other way round.
  static let appGroup = "group.com.brianmangaru.music"
  private let store = UserDefaults(suiteName: CommuteRouteModule.appGroup) ?? .standard
  private static let lastPlaylistKey = "music.lastPlaylist"

  private func orderKey(_ playlist: String) -> String { "music.\(playlist.lowercased()).order" }
  private func indexKey(_ playlist: String) -> String { "music.\(playlist.lowercased()).index" }

  /// Your place from before the shared storage (Commute only), moved over once.
  private func moveOldPlace(_ playlist: String) {
    guard store.stringArray(forKey: orderKey(playlist)) == nil else { return }
    let old = UserDefaults.standard
    let name = playlist.lowercased()
    guard let order = old.stringArray(forKey: "commute.music.\(name).order") else { return }
    store.set(order, forKey: orderKey(playlist))
    store.set(old.integer(forKey: "commute.music.\(name).index"), forKey: indexKey(playlist))
  }

  /// The shuffle as saved (maybe by another app), loaded into memory.
  private func loadSaved(_ playlist: String) {
    moveOldPlace(playlist)
    let order = store.stringArray(forKey: orderKey(playlist)) ?? []
    musicPlaylist = playlist
    musicOrder = order
    musicPositions = Dictionary(uniqueKeysWithValues: order.enumerated().map { ($1, $0) })
  }

  private func play(playlist: String, restart: Bool) throws {
    guard MPMediaLibrary.authorizationStatus() == .authorized else {
      throw NSError(domain: "CommuteRoute", code: 10, userInfo: [NSLocalizedDescriptionKey: "Music access is off. Turn it on in Settings › Commute."])
    }
    let lists = (MPMediaQuery.playlists().collections as? [MPMediaPlaylist]) ?? []
    guard let match = lists.first(where: { ($0.name ?? "").caseInsensitiveCompare(playlist) == .orderedSame }) else {
      throw NSError(domain: "CommuteRoute", code: 11, userInfo: [NSLocalizedDescriptionKey: "No playlist named \"\(playlist)\" in your Music library."])
    }
    // Only songs stored on the phone.
    let items = match.items.filter { !$0.isCloudItem }
    guard !items.isEmpty else {
      throw NSError(domain: "CommuteRoute", code: 12, userInfo: [NSLocalizedDescriptionKey: "\"\(playlist)\" has no downloaded songs."])
    }
    var byId: [String: MPMediaItem] = [:]
    for item in items { byId[String(item.persistentID)] = item }
    let ids = Set(byId.keys)

    moveOldPlace(playlist)
    var order = store.stringArray(forKey: orderKey(playlist)) ?? []
    var index = store.integer(forKey: indexKey(playlist))
    // Music may have kept playing after an app closed, so the saved number can be behind.
    // If the song playing now is further along the shuffle, pick up from there.
    if let id = MPMusicPlayerController.systemMusicPlayer.nowPlayingItem.map({ String($0.persistentID) }),
       let pos = order.firstIndex(of: id), pos > index {
      index = pos
    }

    if restart || order.isEmpty {
      order = Array(ids).shuffled()
      index = 0
    } else {
      // Keep your place: drop deleted songs, slip new songs into the part you haven't heard yet.
      let played = order.prefix(index).filter { ids.contains($0) }
      var rest = order.dropFirst(index).filter { ids.contains($0) }
      for id in ids.subtracting(order) { rest.insert(id, at: Int.random(in: 0...rest.count)) }
      order = Array(played) + rest
      index = played.count
      if index >= order.count {
        // Heard them all: start a new round.
        order = Array(ids).shuffled()
        index = 0
      }
    }
    store.set(order, forKey: orderKey(playlist))
    store.set(index, forKey: indexKey(playlist))
    store.set(playlist, forKey: CommuteRouteModule.lastPlaylistKey)

    musicPlaylist = playlist
    musicOrder = order
    musicPositions = Dictionary(uniqueKeysWithValues: order.enumerated().map { ($1, $0) })

    let player = MPMusicPlayerController.systemMusicPlayer
    player.shuffleMode = .off
    player.repeatMode = .none
    player.setQueue(with: MPMediaItemCollection(items: order[index...].compactMap { byId[$0] }))
  }

  /// Loads the queue, then presses play until iOS reports it's playing. A play() sent right
  /// after setQueue can be ignored, especially while another app (Waze) is opening.
  private func startPlayback(done: @escaping () -> Void) {
    let player = MPMusicPlayerController.systemMusicPlayer
    var finished = false
    let finish: () -> Void = {
      if finished { return }
      finished = true
      done()
    }
    player.prepareToPlay { _ in
      DispatchQueue.main.async { self.keepPlaying(player, triesLeft: 10, finish) }
    }
    // If loading never reports back, try anyway.
    DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
      if !finished { self.keepPlaying(player, triesLeft: 4, finish) }
    }
  }

  private func keepPlaying(_ player: MPMusicPlayerController, triesLeft: Int, _ finish: @escaping () -> Void) {
    if player.playbackState != .playing { player.play() }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
      if player.playbackState == .playing || triesLeft <= 1 {
        finish()
      } else {
        self.keepPlaying(player, triesLeft: triesLeft - 1, finish)
      }
    }
  }

  /// Remembers which song you're on, so the next trip (in any of your apps) picks up there.
  /// Reads the saved shuffle fresh, in case your other app started a new round meanwhile.
  private func noteNowPlaying() {
    guard let playlist = musicPlaylist ?? store.string(forKey: CommuteRouteModule.lastPlaylistKey) else { return }
    loadSaved(playlist)
    guard let id = MPMusicPlayerController.systemMusicPlayer.nowPlayingItem.map({ String($0.persistentID) }),
          let pos = musicPositions[id] else { return }
    store.set(pos, forKey: indexKey(playlist))
  }

  private func musicState(includeArtwork: Bool) -> [String: Any] {
    let player = MPMusicPlayerController.systemMusicPlayer
    var state: [String: Any] = ["isPlaying": player.playbackState == .playing]
    let position = player.currentPlaybackTime
    state["position"] = position.isFinite ? position : 0
    if let item = player.nowPlayingItem {
      state["title"] = item.title ?? "Unknown song"
      state["artist"] = item.artist ?? ""
      state["duration"] = item.playbackDuration
      let id = String(item.persistentID)
      if let pos = musicPositions[id] {
        state["index"] = pos + 1
        state["total"] = musicOrder.count
      }
      if includeArtwork,
         let image = item.artwork?.image(at: CGSize(width: 240, height: 240)),
         let data = image.jpegData(compressionQuality: 0.75) {
        state["artwork"] = "data:image/jpeg;base64," + data.base64EncodedString()
      }
    }
    if let playlist = musicPlaylist { state["playlist"] = playlist }
    return state
  }

  private func startMusicObserving() {
    guard musicObservers.isEmpty else { return }
    let player = MPMusicPlayerController.systemMusicPlayer
    player.beginGeneratingPlaybackNotifications()
    // Catch up with songs that played while this app was closed.
    noteNowPlaying()
    let center = NotificationCenter.default
    musicObservers.append(center.addObserver(forName: .MPMusicPlayerControllerNowPlayingItemDidChange, object: player, queue: .main) { [weak self] _ in
      guard let self = self else { return }
      self.noteNowPlaying()
      self.sendEvent("onMusicChange", self.musicState(includeArtwork: true))
    })
    musicObservers.append(center.addObserver(forName: .MPMusicPlayerControllerPlaybackStateDidChange, object: player, queue: .main) { [weak self] _ in
      guard let self = self else { return }
      self.sendEvent("onMusicChange", self.musicState(includeArtwork: false))
    })
  }

  private func stopMusicObserving() {
    musicObservers.forEach { NotificationCenter.default.removeObserver($0) }
    musicObservers.removeAll()
    MPMusicPlayerController.systemMusicPlayer.endGeneratingPlaybackNotifications()
  }

  private static func route(from: CLLocationCoordinate2D, to: CLLocationCoordinate2D, departing: Date) async throws -> MKRoute {
    let request = MKDirections.Request()
    request.source = MKMapItem(placemark: MKPlacemark(coordinate: from))
    request.destination = MKMapItem(placemark: MKPlacemark(coordinate: to))
    request.transportType = .automobile
    request.departureDate = departing
    let response = try await MKDirections(request: request).calculate()
    guard let route = response.routes.first else {
      throw NSError(domain: "CommuteRoute", code: 2, userInfo: [NSLocalizedDescriptionKey: "No driving route found"])
    }
    return route
  }

  private static func nextQuietTime() -> Date {
    let cal = Calendar.current
    let now = Date()
    var parts = cal.dateComponents([.year, .month, .day], from: now)
    parts.hour = 3
    let today3am = cal.date(from: parts) ?? now
    return today3am > now ? today3am : (cal.date(byAdding: .day, value: 1, to: today3am) ?? now)
  }

  @available(iOS 16.0, *)
  private static func precipName(_ p: Precipitation) -> String {
    switch p {
    case .rain: return "rain"
    case .snow: return "snow"
    case .sleet: return "sleet"
    case .hail: return "hail"
    case .mixed: return "mixed"
    default: return "none"
    }
  }
}
