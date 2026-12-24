import ActivityKit
import SwiftUI
import WidgetKit

// Commute's colours (same as the app and Lift).
private let bg = Color(red: 0x0E / 255, green: 0x11 / 255, blue: 0x16 / 255)
private let text = Color(red: 0xF2 / 255, green: 0xF4 / 255, blue: 0xF7 / 255)
/// Brighter gray than the app's, so it reads over a bright wallpaper (same as Lift's card).
private let sub = Color(red: 0xC3 / 255, green: 0xCA / 255, blue: 0xD5 / 255)
private let track = Color(red: 0x26 / 255, green: 0x2C / 255, blue: 0x36 / 255)
private let blue = Color(red: 0x5A / 255, green: 0xA9 / 255, blue: 0xFF / 255)
private let green = Color(red: 0x4A / 255, green: 0xDE / 255, blue: 0x80 / 255)
private let greenDeep = Color(red: 0x13 / 255, green: 0x28 / 255, blue: 0x1B / 255)
private let orange = Color(red: 0xFF / 255, green: 0xB8 / 255, blue: 0x6B / 255)

private func hex(_ s: String) -> Color {
  let v = UInt64(s.replacingOccurrences(of: "#", with: ""), radix: 16) ?? 0x5AA9FF
  return Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
}

/// "8:42" (no AM/PM: the big number has to fit), rounded to the nearest minute like the app.
private func clock(_ d: Date) -> String {
  let f = DateFormatter()
  f.dateFormat = "h:mm"
  let rounded = Date(timeIntervalSinceReferenceDate: (d.timeIntervalSinceReferenceDate / 60).rounded() * 60)
  return f.string(from: rounded)
}

private func miles(_ m: Double) -> String {
  m < 10 ? String(format: "%.1f mi", m) : "\(Int(m.rounded())) mi"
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
          LockScreenTrip(context: context)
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
    if state.arrived {
      Image(systemName: "checkmark").foregroundColor(green).font(.caption2.bold())
    } else {
      // Round 30: plain minutes left, worked out only when Commute sends a new estimate.
      // No stopwatch, so standing still keeps the same number and it never hits 0 on its own.
      Text("\(minutesLeft) min")
        .monospacedDigit()
        .font(.caption2.bold())
        .foregroundColor(blue)
        .lineLimit(1)
        .frame(maxWidth: 52)
    }
  }
  private var minutesLeft: Int {
    max(1, Int((state.eta.timeIntervalSinceNow / 60).rounded()))
  }
}

/// Three looks, each three rows so it fits the Lock Screen (about 160 pt):
/// driving (arrival time in big white), arriving (green outline, minutes left), arrived ("You're here").
private struct LockScreenTrip: View {
  let context: ActivityViewContext<TripActivityAttributes>

  var body: some View {
    let state = context.state
    // Close and past halfway, so a short trip (like the gym) starts out on the Driving look.
    let arriving = !state.arrived && state.milesLeft > 0 && state.milesLeft < 1 && state.progress >= 0.5
    Group {
      if state.arrived {
        Arrived(state: state, destination: context.attributes.destination)
      } else if arriving {
        Arriving(state: state, destination: context.attributes.destination)
      } else {
        Driving(state: state, destination: context.attributes.destination)
      }
    }
    .padding(14)
    .overlay(
      RoundedRectangle(cornerRadius: 22, style: .continuous)
        .strokeBorder(green, lineWidth: state.arrived || arriving ? 2 : 0)
    )
  }
}

/// A 40×40 tile with the place's icon on its deep colour (or green once you're close).
private struct Tile: View {
  let symbol: String
  let color: Color
  let deep: Color
  var body: some View {
    RoundedRectangle(cornerRadius: 11, style: .continuous)
      .fill(deep)
      .frame(width: 40, height: 40)
      .overlay(Image(systemName: symbol).font(.system(size: 19, weight: .semibold)).foregroundColor(color))
  }
}

/// Trip progress, 1.6× the usual height.
private struct Progress: View {
  let state: TripActivityAttributes.ContentState
  let color: Color
  var body: some View {
    let done = min(1, max(0.03, state.progress))
    GeometryReader { g in
      ZStack(alignment: .leading) {
        Capsule().fill(track)
        Capsule().fill(color).frame(width: g.size.width * done)
      }
    }
    .frame(height: 6)
  }
}

private struct Driving: View {
  let state: TripActivityAttributes.ContentState
  let destination: String
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 10) {
        Tile(symbol: state.symbol, color: hex(state.colorHex), deep: hex(state.deepHex))
        VStack(alignment: .leading, spacing: 2) {
          Text(destination).font(.system(size: 17, weight: .bold)).foregroundColor(text).lineLimit(1)
          HStack(spacing: 0) {
            if state.delayMin > 0 {
              Text("+\(state.delayMin) min").fontWeight(.semibold).foregroundColor(orange)
              Text(" traffic").foregroundColor(sub)
            } else {
              Text("\(state.trafficLabel) traffic").foregroundColor(sub)
            }
            if state.milesLeft > 0 {
              Text(" · \(miles(state.milesLeft)) left").foregroundColor(sub)
            }
          }
          .font(.system(size: 15))
          .lineLimit(1)
        }
        Spacer(minLength: 4)
        VStack(alignment: .trailing, spacing: 0) {
          Text(clock(state.eta))
            .font(.system(size: 40, weight: .heavy, design: .rounded))
            .monospacedDigit()
            .foregroundColor(.white)
            .minimumScaleFactor(0.7)
            .lineLimit(1)
          Text("arrive").font(.system(size: 12)).foregroundColor(sub)
        }
      }
      Progress(state: state, color: hex(state.colorHex))
      if !state.textedLine.isEmpty {
        HStack(spacing: 5) {
          Image(systemName: "message.fill").font(.system(size: 11)).foregroundColor(green)
          Text(state.textedLine).font(.system(size: 13)).foregroundColor(sub).lineLimit(1)
        }
      }
    }
  }
}

/// Close: the big number is the road distance left (always right), with the arrival time small under it.
private struct Arriving: View {
  let state: TripActivityAttributes.ContentState
  let destination: String
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 10) {
        Tile(symbol: state.symbol, color: green, deep: greenDeep)
        VStack(alignment: .leading, spacing: 2) {
          Text("Arriving at \(destination)").font(.system(size: 17, weight: .bold)).foregroundColor(text).lineLimit(1)
          Text("\(state.trafficLabel) traffic")
            .font(.system(size: 15))
            .foregroundColor(sub)
            .lineLimit(1)
        }
        Spacer(minLength: 4)
        VStack(alignment: .trailing, spacing: 0) {
          Text(miles(state.milesLeft))
            .font(.system(size: 34, weight: .heavy, design: .rounded))
            .monospacedDigit()
            .foregroundColor(green)
            .minimumScaleFactor(0.7)
            .lineLimit(1)
          Text("arrive \(clock(state.eta))").font(.system(size: 12)).foregroundColor(sub)
        }
      }
      Progress(state: state, color: green)
      if !state.textedLine.isEmpty {
        Text(state.textedLine).font(.system(size: 13)).foregroundColor(sub).lineLimit(1)
      }
    }
  }
}

private struct Arrived: View {
  let state: TripActivityAttributes.ContentState
  let destination: String
  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(spacing: 10) {
        Tile(symbol: "checkmark", color: green, deep: greenDeep)
        VStack(alignment: .leading, spacing: 2) {
          Text("You're here").font(.system(size: 24, weight: .bold)).foregroundColor(green)
          Text(state.arrivedAt.map { "\(destination) · \(clock($0))" } ?? destination)
            .font(.system(size: 15))
            .foregroundColor(sub)
            .lineLimit(1)
        }
        Spacer()
      }
      // Tapping the card opens Messages with the arrival text ready (widgetURL).
      if !state.arrivedLine.isEmpty {
        HStack(spacing: 8) {
          Image(systemName: "message.fill").font(.system(size: 14)).foregroundColor(green)
          Text(state.arrivedLine).font(.system(size: 14)).foregroundColor(Color(red: 0.87, green: 0.97, blue: 0.91)).lineLimit(1)
          Spacer(minLength: 4)
          Image(systemName: "chevron.right").font(.system(size: 12, weight: .semibold)).foregroundColor(green)
        }
        .padding(.horizontal, 11)
        .padding(.vertical, 9)
        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(greenDeep))
      }
    }
  }
}
