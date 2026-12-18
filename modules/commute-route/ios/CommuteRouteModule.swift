import ExpoModulesCore
import MapKit
import WeatherKit

/// Apple-only data for Commute:
/// - getDriveRoute: drive time leaving now (includes live traffic) + route line
/// - searchPlaces: Apple Maps place search ("stop & shop") near you
/// - getWeather: Apple Weather now + the next rain/snow/ice in the coming 12 hours
public class CommuteRouteModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CommuteRoute")

    AsyncFunction("getDriveRoute") { (fromLat: Double, fromLng: Double, toLat: Double, toLng: Double, promise: Promise) in
      let request = MKDirections.Request()
      request.source = MKMapItem(placemark: MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: fromLat, longitude: fromLng)))
      request.destination = MKMapItem(placemark: MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: toLat, longitude: toLng)))
      request.transportType = .automobile
      request.departureDate = Date()

      let directions = MKDirections(request: request)
      directions.calculate { response, error in
        // Keep `directions` alive until Apple answers.
        _ = directions

        if let error = error {
          promise.reject("E_ROUTE", error.localizedDescription)
          return
        }
        guard let route = response?.routes.first else {
          promise.reject("E_NO_ROUTE", "No driving route found")
          return
        }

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

        promise.resolve([
          "seconds": route.expectedTravelTime,
          "meters": route.distance,
          "coordinates": points,
        ])
      }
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

      var result: [String: Any] = [
        "temperatureF": current.temperature.converted(to: .fahrenheit).value,
        "condition": current.condition.description,
      ]

      // The first hour in the next 12 with rain, snow or ice worth warning about.
      let now = Date()
      let soon = now.addingTimeInterval(12 * 3600)
      for hour in weather.hourlyForecast.forecast where hour.date > now && hour.date < soon {
        guard hour.precipitationChance >= 0.4 else { continue }
        let tempF = hour.temperature.converted(to: .fahrenheit).value
        var kind: String?
        switch hour.precipitation {
        case .snow: kind = "snow"
        case .sleet, .hail, .mixed: kind = "ice"
        case .rain: kind = tempF <= 33 ? "ice" : "rain"
        default: kind = nil
        }
        if let kind = kind {
          result["hazard"] = [
            "kind": kind,
            "time": hour.date.timeIntervalSince1970 * 1000,
            "chance": hour.precipitationChance,
          ]
          break
        }
      }

      // Official National Weather Service warnings, when there are any.
      if let alert = weather.weatherAlerts?.first {
        result["alert"] = alert.summary
      }

      // Apple requires showing its Weather mark and a link to its data sources.
      if let attribution = try? await service.attribution {
        result["attributionLogo"] = attribution.combinedMarkDarkURL.absoluteString
        result["attributionUrl"] = attribution.legalPageURL.absoluteString
      }
      return result
    }
  }
}
