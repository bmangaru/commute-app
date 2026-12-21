import ActivityKit
import SwiftUI
import WidgetKit

// Commute's colours (same as the app and Lift).
private let bg = Color(red: 0x0E / 255, green: 0x11 / 255, blue: 0x16 / 255)
private let text = Color(red: 0xF2 / 255, green: 0xF4 / 255, blue: 0xF7 / 255)
private let sub = Color(red: 0x9A / 255, green: 0xA4 / 255, blue: 0xB2 / 255)
private let blue = Color(red: 0x5A / 255, green: 0xA9 / 255, blue: 0xFF / 255)
private let green = Color(red: 0x34 / 255, green: 0xC7 / 255, blue: 0x59 / 255)

private func hex(_ s: String) -> Color {
  let v = UInt64(s.replacingOccurrences(of: "#", with: ""), radix: 16) ?? 0x5FD47E
  return Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
}

/// The trip: a card on the Lock Screen, and only the minutes left in the Dynamic Island (like Lift).
/// While driving it's read-only. Once you've arrived, tapping it opens Commute's Messages sheet.
struct TripLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: TripActivityAttributes.self) { context in
      LockScreenTrip(context: context)
        .activityBackgroundTint(bg)
        .activitySystemActionForegroundColor(text)
        .widgetURL(URL(string: context.state.arrived ? "commute://text-arrived" : "commute://trip"))
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.bottom) {
          LockScreenTrip(context: context).padding(.top, 4)
        }
      } compactLeading: {
        EmptyView()
      } compactTrailing: {
        IslandTime(state: context.state)
      } minimal: {
        IslandTime(state: context.state)
      }
      .widgetURL(URL(string: context.state.arrived ? "commute://text-arrived" : "commute://trip"))
    }
  }
}

/// Just the time left, as small as the island allows. A check mark once you're there.
private struct IslandTime: View {
  let state: TripActivityAttributes.ContentState
  var body: some View {
    if state.arrived || state.eta <= Date() {
      Image(systemName: "checkmark").foregroundColor(green).font(.caption2.bold())
    } else {
      Text(timerInterval: min(Date(), state.eta)...state.eta, countsDown: true)
        .monospacedDigit()
        .font(.caption2.bold())
        .foregroundColor(blue)
        .frame(maxWidth: 48)
    }
  }
}

private struct LockScreenTrip: View {
  let context: ActivityViewContext<TripActivityAttributes>

  var body: some View {
    let state = context.state
    if state.arrived {
      VStack(alignment: .leading, spacing: 6) {
        HStack(spacing: 6) {
          Image(systemName: "checkmark.circle.fill").foregroundColor(green)
          Text("You're at \(context.attributes.destination)")
            .font(.headline)
            .foregroundColor(text)
            .lineLimit(1)
        }
        Text(state.arrivedLine)
          .font(.subheadline)
          .foregroundColor(sub)
          .lineLimit(2)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(16)
    } else {
      VStack(alignment: .leading, spacing: 8) {
        HStack(alignment: .firstTextBaseline) {
          HStack(spacing: 4) {
            Image(systemName: "location.fill").font(.caption).foregroundColor(blue)
            Text(context.attributes.destination)
              .font(.headline)
              .foregroundColor(text)
              .lineLimit(1)
          }
          Spacer()
          Text("Arrive \(state.eta, style: .time)")
            .font(.subheadline.weight(.semibold))
            .foregroundColor(sub)
        }
        HStack(alignment: .firstTextBaseline) {
          Text(timerInterval: min(Date(), state.eta)...state.eta, countsDown: true)
            .font(.system(size: 30, weight: .bold, design: .rounded))
            .monospacedDigit()
            .foregroundColor(text)
            .frame(maxWidth: 150, alignment: .leading)
          Spacer()
          HStack(spacing: 5) {
            Circle().fill(hex(state.trafficHex)).frame(width: 8, height: 8)
            Text(state.delayMin > 0 ? "\(state.trafficLabel) +\(state.delayMin) min" : state.trafficLabel)
              .font(.subheadline.weight(.semibold))
              .foregroundColor(hex(state.trafficHex))
          }
        }
        Text(state.textedLine)
          .font(.footnote)
          .foregroundColor(sub)
          .lineLimit(1)
      }
      .padding(16)
    }
  }
}
