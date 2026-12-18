import ExpoModulesCore
import MapKit
import WeatherKit

/// Apple-only data for Commute:
/// - getDriveRoute: drive time leaving now (live traffic), the usual time with light
///   traffic (for "+N min"), and the route line
/// - searchPlaces: Apple Maps place search ("stop & shop") near you
/// - getWeather: Apple Weather now, the next 12 hours and the next 3 days
public class CommuteRouteModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CommuteRoute")

    AsyncFunction("getDriveRoute") { (fromLat: Double, fromLng: Double, toLat: Double, toLng: Double) async throws -> [String: Any] in
      let from = CLLocationCoordinate2D(latitude: fromLat, longitude: fromLng)
      let to = CLLocationCoordinate2D(latitude: toLat, longitude: toLng)
      let route = try await CommuteRouteModule.route(from: from, to: to, departing: Date())

      let count = route.polyline.pointCount
      var coords = [CLLocationCoordinate2D](repeating: kCLLocationCoordinate2DInvalid, count: count)
      route.polyline.getCoordinates(&coords, range: NSRange(location: 0, length: count))

      // About 300 points is plenty to draw the line on a phone screen.
      let step = max(1, count / 300)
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

    AsyncFunction("searchPlaces") { (query: String, lat: Double, lng: Double) async throws -> [[String: Any]] in
      let request = MKLocalSearch.Request()
      request.naturalLanguageQuery = query
      request.region = MKCoordinateRegion(
        center: CLLocationCoordinate2D(latitude: lat, longitude: lng),
        latitudinalMeters: 60_000,
        longitudinalMeters: 60_000
      )
      request.resultTypes = [.pointOfInterest, .address]

      let response = try await MKLocalSearch(request: request).start()
      return response.mapItems.prefix(12).map { item in
        let c = item.placemark.coordinate
        return [
          "name": item.name ?? query,
          "address": item.placemark.title ?? "",
          "latitude": c.latitude,
          "longitude": c.longitude,
        ]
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
        .prefix(12)
        .map { hour in
          [
            "time": hour.date.timeIntervalSince1970 * 1000,
            "tempF": hour.temperature.converted(to: .fahrenheit).value,
            "condition": hour.condition.description,
            "precip": CommuteRouteModule.precipName(hour.precipitation),
            "chance": hour.precipitationChance,
            "isDaylight": hour.isDaylight,
          ]
        }

      let daily: [[String: Any]] = weather.dailyForecast.forecast.prefix(3).map { day in
        [
          "date": day.date.timeIntervalSince1970 * 1000,
          "highF": day.highTemperature.converted(to: .fahrenheit).value,
          "lowF": day.lowTemperature.converted(to: .fahrenheit).value,
          "condition": day.condition.description,
          "precip": CommuteRouteModule.precipName(day.precipitation),
          "chance": day.precipitationChance,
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
        // Official National Weather Service warnings, when there are any.
        "alerts": (weather.weatherAlerts ?? []).map { $0.summary },
      ]

      // Apple requires showing its Weather mark and a link to its data sources.
      if let attribution = try? await service.attribution {
        result["attributionLogo"] = attribution.combinedMarkDarkURL.absoluteString
        result["attributionUrl"] = attribution.legalPageURL.absoluteString
      }
      return result
    }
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
