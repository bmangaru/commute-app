import Foundation

/// Round 28: Commute's backup in the user's own iCloud Drive (iCloud Drive › Commute › "Commute backup.json").
/// Same approach as Lift 1.4.0: one JSON file, no server. Call these off the main thread.
enum ICloudBackup {
  static let fileName = "Commute backup.json"

  /// Quick check: is iCloud signed in and on for this app?
  static var isOn: Bool { FileManager.default.ubiquityIdentityToken != nil }

  /// iCloud Drive › Commute (the app's iCloud container's Documents folder), or nil when iCloud is off.
  static func folder() -> URL? {
    guard let root = FileManager.default.url(forUbiquityContainerIdentifier: nil) else { return nil }
    let dir = root.appendingPathComponent("Documents", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
  }

  /// Saves the backup. Keeps the last copy as "(previous)" when it's over 6 hours old.
  static func save(_ text: String) throws -> Double {
    guard let dir = folder() else { throw NSError(domain: "Commute", code: 1, userInfo: [NSLocalizedDescriptionKey: "iCloud Drive is off on this iPhone"]) }
    let file = dir.appendingPathComponent(fileName)
    let fm = FileManager.default
    if let attrs = try? fm.attributesOfItem(atPath: file.path), let modified = attrs[.modificationDate] as? Date,
       Date().timeIntervalSince(modified) > 6 * 3600 {
      let previous = dir.appendingPathComponent("Commute backup (previous).json")
      try? fm.removeItem(at: previous)
      try? fm.copyItem(at: file, to: previous)
    }
    try text.write(to: file, atomically: true, encoding: .utf8)
    return Date().timeIntervalSince1970 * 1000
  }

  /// Reads the backup. On a new phone the file may not be downloaded yet, so it asks iCloud
  /// for it and keeps trying for up to 15 seconds. nil = no backup (or iCloud is off).
  static func load() -> [String: Any]? {
    guard let dir = folder() else { return nil }
    let file = dir.appendingPathComponent(fileName)
    let fm = FileManager.default
    try? fm.startDownloadingUbiquitousItem(at: file)
    for _ in 0..<30 {
      if let text = try? String(contentsOf: file, encoding: .utf8) {
        let attrs = try? fm.attributesOfItem(atPath: file.path)
        let modified = (attrs?[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
        return ["text": text, "savedAt": modified * 1000]
      }
      // Not there at all (and no iCloud placeholder): nothing to wait for.
      let placeholder = dir.appendingPathComponent(".\(fileName).icloud")
      if !fm.fileExists(atPath: file.path) && !fm.fileExists(atPath: placeholder.path) { return nil }
      Thread.sleep(forTimeInterval: 0.5)
    }
    return nil
  }
}
