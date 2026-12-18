import ExpoModulesCore
import MapKit

/// Asks Apple Maps for a driving route that leaves now (so it includes live traffic)
/// and returns the drive time, distance and a simplified route line.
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
  }
}
