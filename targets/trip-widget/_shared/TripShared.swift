// Shared by the Commute app and its Lock Screen widget (files in _shared are built into both).

import ActivityKit
import Foundation

/// What the trip's Lock Screen card shows. Keep identical to the copy in modules/commute-trip:
/// iOS matches the two by name.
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

  /// "School"
  var destination: String
  var placeId: String
}
