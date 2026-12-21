// Shared by the Commute app and its Lock Screen widget (files in _shared are built into both).

import ActivityKit
import Foundation

/// What the trip's Lock Screen card shows. Keep identical to the copy in modules/commute-trip:
/// iOS matches the two by name.
@available(iOS 16.1, *)
struct TripActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    /// When you'll get there, as a clock time. The minutes left count down from it on the phone.
    var eta: Date
    /// "Light", "Moderate" or "Heavy", its colour as hex, and the delay in minutes.
    var trafficLabel: String
    var trafficHex: String
    var delayMin: Int
    /// "Texted Mom & Dad: “I'm leaving home”" or "Not texted yet".
    var textedLine: String
    /// You're within your "I'm at a place" distance of the destination.
    var arrived: Bool
    /// "Tap to text Mom & Dad: “I am at school”"
    var arrivedLine: String
  }

  /// "School"
  var destination: String
  var placeId: String
}
