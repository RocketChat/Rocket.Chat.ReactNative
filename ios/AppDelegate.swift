public import Expo
import React
import ReactAppDependencyProvider
import Firebase
import Bugsnag
import WatchConnectivity
import PushKit
import SDWebImage
import SQLite3

@UIApplicationMain
public class AppDelegate: ExpoAppDelegate {
  public var window: UIWindow?

  var reactNativeDelegate: ReactNativeDelegate?
  public var reactNativeFactory: RCTReactNativeFactory?
  var watchConnection: WatchConnection?

  private static let sidecarSuffixesThenMain = ["-wal", "-shm", "-journal", ""]

  public override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // IMPORTANT: Initialize MMKV encryption FIRST, before any other initialization
    // This reads existing encryption key or generates a new one for fresh installs
    // Must run before Firebase, Bugsnag, and React Native start
    MMKVKeyManager.initialize()
    
    FirebaseApp.configure()
    Bugsnag.start()
    migrateLegacyExperimentalDatabases()
    SDWebImageDownloader.shared.setValue(Self.userAgent, forHTTPHeaderField: "User-Agent")
    ReplyNotification.configure()
    InvertedScrollEdgeEffects.install()
    if !VoipRegion.isChina() {
      VoipService.voipRegistration()
      RNCallKeep.setup([
        "appName": "Rocket.Chat",
        "supportsVideo": false,
        "maximumCallGroups": 1,
        "maximumCallsPerCallGroup": 1,
        "includesCallsInRecents": true
      ])
    }
      
    let delegate = ReactNativeDelegate()
    let factory = ExpoReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory

    let result = super.application(application, didFinishLaunchingWithOptions: launchOptions)

    // Initialize SSL Pinning
     SSLPinning().migrate()

    // Initialize Watch Connection
    watchConnection = WatchConnection(session: WCSession.default)

    return result
  }

  private func migrateLegacyExperimentalDatabases() {
    let fileManager = FileManager.default
    let groupDir = fileManager.groupDir()
    let legacySuffix = "-experimental.db"
    let serversLegacyName = "default\(legacySuffix)"
    let serversLegacyPath = "\(groupDir)/\(serversLegacyName)"
    guard isFile(atPath: serversLegacyPath),
          let groupFiles = try? fileManager.contentsOfDirectory(atPath: groupDir) else {
      return
    }
    let legacyNames = groupFiles.filter { $0.hasSuffix(legacySuffix) && isFile(atPath: "\(groupDir)/\($0)") }
    var targetKept = false
    for name in legacyNames.filter({ $0 != serversLegacyName }) + [serversLegacyName] {
      let from = "\(groupDir)/\(name)"
      let to = "\(groupDir)/\(name.dropLast(legacySuffix.count)).db"
      if to == serversLegacyPath || (name == serversLegacyName && targetKept) {
        continue
      }
      if let size = (try? fileManager.attributesOfItem(atPath: to))?[.size] as? Int, size > 0 {
        guard name == serversLegacyName, isReplaceableServersDatabase(atPath: to) else {
          targetKept = true
          continue
        }
        discardDatabase(atPath: to)
      }
      foldWalIntoMainFile(atPath: from)
      for suffix in Self.sidecarSuffixesThenMain where fileManager.fileExists(atPath: from + suffix) {
        guard Darwin.rename(from + suffix, to + suffix) == 0 else {
          let code = errno
          fatalError("Failed to migrate \(name + suffix): errno \(code)")
        }
      }
    }
  }

  private func isFile(atPath path: String) -> Bool {
    var isDirectory: ObjCBool = false
    return FileManager.default.fileExists(atPath: path, isDirectory: &isDirectory) && !isDirectory.boolValue
  }

  private func foldWalIntoMainFile(atPath path: String) {
    var database: OpaquePointer?
    defer { sqlite3_close(database) }
    guard FileManager.default.fileExists(atPath: path + "-wal") else {
      return
    }
    guard sqlite3_open_v2(path, &database, SQLITE_OPEN_READWRITE, nil) == SQLITE_OK else {
      print("Legacy database migration: could not open the legacy database to fold its WAL")
      return
    }
    var statement: OpaquePointer?
    defer { sqlite3_finalize(statement) }
    guard sqlite3_prepare_v2(database, "PRAGMA wal_checkpoint(TRUNCATE)", -1, &statement, nil) == SQLITE_OK,
          sqlite3_step(statement) == SQLITE_ROW,
          sqlite3_column_int(statement, 0) == 0 else {
      print("Legacy database migration: could not fold the legacy WAL into the main file")
      return
    }
  }

  private func isReplaceableServersDatabase(atPath path: String) -> Bool {
    var database: OpaquePointer?
    defer { sqlite3_close(database) }
    guard sqlite3_open_v2(path, &database, SQLITE_OPEN_READONLY, nil) == SQLITE_OK else {
      print("Legacy database migration: could not open the target database")
      return false
    }
    var statement: OpaquePointer?
    defer { sqlite3_finalize(statement) }
    guard sqlite3_prepare_v2(database, "SELECT COUNT(*) FROM servers", -1, &statement, nil) == SQLITE_OK,
          sqlite3_step(statement) == SQLITE_ROW else {
      print("Legacy database migration: could not read servers from the target database")
      return false
    }
    return sqlite3_column_int64(statement, 0) == 0
  }

  private func discardDatabase(atPath path: String) {
    let fileManager = FileManager.default
    for suffix in Self.sidecarSuffixesThenMain where fileManager.fileExists(atPath: path + suffix) {
      do {
        try fileManager.removeItem(atPath: path + suffix)
      } catch {
        fatalError("Failed to discard \(path + suffix): \(error.localizedDescription)")
      }
    }
  }
}

extension AppDelegate {
  static var userAgent: String {
    let info = Bundle.main.infoDictionary
    let version = info?["CFBundleShortVersionString"] as? String ?? ""
    let build = info?["CFBundleVersion"] as? String ?? ""
    return "RC Mobile; ios \(UIDevice.current.systemVersion); v\(version) (\(build))"
  }
}

extension AppDelegate: ExpoReactNativeFactoryProvider {
  public var reactNativeFactoryModuleName: String {
    "RocketChatRN"
  }
}

class ReactNativeDelegate: ExpoReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
