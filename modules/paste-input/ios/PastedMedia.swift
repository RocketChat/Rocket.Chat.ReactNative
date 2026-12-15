import UIKit
import UniformTypeIdentifiers

struct MediaFormat {
  let typeIdentifier: String
  let fileExtension: String
  let mimeType: String
}

extension MediaFormat {
  init?(_ type: UTType) {
    guard let fileExtension = type.preferredFilenameExtension, let mimeType = type.preferredMIMEType else {
      return nil
    }
    self.init(typeIdentifier: type.identifier, fileExtension: fileExtension, mimeType: mimeType)
  }
}

struct PastedMediaSource {
  let provider: NSItemProvider
  let format: MediaFormat
}

struct PastedContent {
  let media: [PastedMediaSource]
  let text: String?
}

enum PastedMedia {
  private static let preferredTypes: [UTType] = [.gif, .png, .jpeg, .mpeg4Movie, .quickTimeMovie]
  private static let directory = FileManager.default.temporaryDirectory.appendingPathComponent("PastedMedia", isDirectory: true)

  static func pasteboardHasMedia() -> Bool {
    let typesPerItem = UIPasteboard.general.types(forItemSet: nil) ?? []
    return typesPerItem.contains { mediaFormat(among: $0) != nil }
  }

  static func readPasteboard() -> PastedContent {
    let pasteboard = UIPasteboard.general
    let typesPerItem = pasteboard.types(forItemSet: nil) ?? []
    let providers = pasteboard.itemProviders
    var media: [PastedMediaSource] = []
    var textParts: [String] = []
    for (index, itemTypes) in typesPerItem.enumerated() {
      if let format = mediaFormat(among: itemTypes), index < providers.count {
        media.append(PastedMediaSource(provider: providers[index], format: format))
      } else if let text = plainText(ofItem: index, in: pasteboard) {
        textParts.append(text)
      }
    }
    return PastedContent(media: media, text: textParts.isEmpty ? nil : textParts.joined(separator: "\n"))
  }

  static func copyToFiles(_ sources: [PastedMediaSource], completion: @escaping ([[String: Any]]) -> Void) {
    let group = DispatchGroup()
    let lock = NSLock()
    var files = [[String: Any]?](repeating: nil, count: sources.count)
    for (index, source) in sources.enumerated() {
      group.enter()
      copyToFile(source) { file in
        lock.lock()
        files[index] = file
        lock.unlock()
        group.leave()
      }
    }
    group.notify(queue: .main) {
      completion(files.compactMap { $0 })
    }
  }

  private static func copyToFile(_ source: PastedMediaSource, completion: @escaping ([String: Any]?) -> Void) {
    let fileName = "\(UUID().uuidString).\(source.format.fileExtension)"
    let destination = directory.appendingPathComponent(fileName)
    source.provider.loadFileRepresentation(forTypeIdentifier: source.format.typeIdentifier) { loadedFile, _ in
      guard let loadedFile else {
        completion(nil)
        return
      }
      do {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try FileManager.default.copyItem(at: loadedFile, to: destination)
      } catch {
        completion(nil)
        return
      }
      let fileSize = (try? destination.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
      completion(["uri": destination.absoluteString, "type": source.format.mimeType, "fileName": fileName, "fileSize": fileSize])
    }
  }

  private static let plainTextEncodings: [(type: UTType, encoding: String.Encoding)] = [
    (.utf8PlainText, .utf8),
    (.utf16PlainText, .utf16),
    (.plainText, .utf8)
  ]

  private static func plainText(ofItem index: Int, in pasteboard: UIPasteboard) -> String? {
    let itemSet = IndexSet(integer: index)
    for (type, encoding) in plainTextEncodings {
      switch pasteboard.values(forPasteboardType: type.identifier, inItemSet: itemSet)?.first {
      case let text as String:
        return text
      case let data as Data:
        if let text = String(data: data, encoding: encoding) {
          return text
        }
      default:
        continue
      }
    }
    return nil
  }

  private static func mediaFormat(among identifiers: [String]) -> MediaFormat? {
    let mediaTypes = identifiers.compactMap(UTType.init).filter { $0.conforms(to: .image) || $0.conforms(to: .movie) }
    let candidates = preferredTypes.filter(mediaTypes.contains) + mediaTypes
    return candidates.lazy.compactMap(MediaFormat.init).first
  }
}
