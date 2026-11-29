import UIKit
import UniformTypeIdentifiers

struct PastedMediaItem {
  let data: Data
  let type: UTType
}

enum PastedMedia {
  private static let preferredTypes: [UTType] = [.gif, .png, .jpeg, .mpeg4Movie, .quickTimeMovie]

  static func pasteboardHasMedia(_ pasteboard: UIPasteboard = .general) -> Bool {
    let typesPerItem = pasteboard.types(forItemSet: nil) ?? []
    return typesPerItem.contains { mediaType(among: $0) != nil }
  }

  static func readPasteboard(_ pasteboard: UIPasteboard = .general) -> [PastedMediaItem] {
    let typesPerItem = pasteboard.types(forItemSet: nil) ?? []
    return typesPerItem.enumerated().compactMap { index, itemTypes in
      guard let type = mediaType(among: itemTypes) else {
        return nil
      }
      let itemSet = IndexSet(integer: index)
      if let data = pasteboard.data(forPasteboardType: type.identifier, inItemSet: itemSet)?.first as? Data {
        return PastedMediaItem(data: data, type: type)
      }
      let image = pasteboard.values(forPasteboardType: type.identifier, inItemSet: itemSet)?.first as? UIImage
      return image?.pngData().map { PastedMediaItem(data: $0, type: .png) }
    }
  }

  static func write(_ items: [PastedMediaItem]) -> [[String: Any]] {
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent("PastedMedia", isDirectory: true)
    try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    return items.compactMap { item in
      guard let fileExtension = item.type.preferredFilenameExtension, let mimeType = item.type.preferredMIMEType else {
        return nil
      }
      let fileName = "\(UUID().uuidString).\(fileExtension)"
      let fileUrl = directory.appendingPathComponent(fileName)
      do {
        try item.data.write(to: fileUrl)
      } catch {
        return nil
      }
      return ["uri": fileUrl.absoluteString, "type": mimeType, "fileName": fileName, "fileSize": item.data.count]
    }
  }

  private static func mediaType(among identifiers: [String]) -> UTType? {
    let mediaTypes = identifiers.compactMap(UTType.init).filter { type in
      (type.conforms(to: .image) || type.conforms(to: .movie))
        && type.preferredFilenameExtension != nil
        && type.preferredMIMEType != nil
    }
    return preferredTypes.first { mediaTypes.contains($0) } ?? mediaTypes.first
  }
}
