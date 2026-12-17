import Foundation
import MobileCrypto
import UniformTypeIdentifiers
import UserNotifications

enum NotificationImageAttachment {
    static func download(imagePath: String, server: String, credentials: Credentials, completion: @escaping (UNNotificationAttachment?) -> Void) {
        fetch(path: imagePath, server: server, credentials: credentials) { download in
            guard let download = download,
                  let mimeType = download.mimeType,
                  let imageType = UTType(mimeType: mimeType),
                  imageType.conforms(to: .image) else {
                completion(nil)
                return
            }
            completion(makeAttachment(from: download.location, imageType: imageType) { _ in true })
        }
    }

    static func download(encryptedImage: EncryptedImage, server: String, credentials: Credentials, completion: @escaping (UNNotificationAttachment?) -> Void) {
        guard let imageType = UTType(mimeType: encryptedImage.mimeType), imageType.conforms(to: .image) else {
            completion(nil)
            return
        }
        fetch(path: encryptedImage.path, server: server, credentials: credentials) { download in
            guard let download = download else {
                completion(nil)
                return
            }
            completion(makeAttachment(from: download.location, imageType: imageType) { fileURL in
                decrypt(fileURL: fileURL, encryptedImage: encryptedImage)
            })
        }
    }

    private struct Download {
        let location: URL
        let mimeType: String?
    }

    private static func fetch(path: String, server: String, credentials: Credentials, completion: @escaping (Download?) -> Void) {
        guard let serverURL = URL(string: server),
              let imageURL = resolveImageURL(path: path, server: server, serverURL: serverURL) else {
            completion(nil)
            return
        }

        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 15
        let session = URLSession(configuration: config, delegate: CredentialsRedirectDelegate(serverURL: serverURL), delegateQueue: nil)

        var request = URLRequest(url: imageURL)
        request.addValue(Bundle.userAgent, forHTTPHeaderField: "User-Agent")
        request.addValue(credentials.userId, forHTTPHeaderField: "x-user-id")
        request.addValue(credentials.userToken, forHTTPHeaderField: "x-auth-token")

        let task = session.downloadTask(with: request) { location, response, error in
            guard error == nil,
                  let location = location,
                  let httpResponse = response as? HTTPURLResponse,
                  httpResponse.statusCode == 200 else {
                completion(nil)
                return
            }
            completion(Download(location: location, mimeType: httpResponse.mimeType))
        }
        task.resume()
        session.finishTasksAndInvalidate()
    }

    private static func resolveImageURL(path: String, server: String, serverURL: URL) -> URL? {
        guard path.hasPrefix("/"), !path.hasPrefix("//"),
              let imageURL = URL(string: server.trimmingSuffix("/") + path),
              imageURL.user == nil, imageURL.password == nil,
              imageURL.hasOrigin(of: serverURL) else {
            return nil
        }
        return imageURL
    }

    private static func decrypt(fileURL: URL, encryptedImage: EncryptedImage) -> Bool {
        guard AESCrypto.decryptFile(fileURL.path, base64UrlKey: encryptedImage.key, base64Iv: encryptedImage.iv) != nil,
              let checksum = FileUtils.calculateSha256Checksum(fileURL.path) else {
            return false
        }
        return checksum.caseInsensitiveCompare(encryptedImage.sha256) == .orderedSame
    }

    private static func makeAttachment(from location: URL, imageType: UTType, prepare: (URL) -> Bool) -> UNNotificationAttachment? {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let fileURL = directory.appendingPathComponent("image").appendingPathExtension(for: imageType)
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try FileManager.default.moveItem(at: location, to: fileURL)
            guard prepare(fileURL) else {
                try? FileManager.default.removeItem(at: directory)
                return nil
            }
            return try UNNotificationAttachment(
                identifier: "image",
                url: fileURL,
                options: [UNNotificationAttachmentOptionsTypeHintKey: imageType.identifier]
            )
        } catch {
            try? FileManager.default.removeItem(at: directory)
            return nil
        }
    }
}

private final class CredentialsRedirectDelegate: NSObject, URLSessionTaskDelegate {
    private let serverURL: URL

    init(serverURL: URL) {
        self.serverURL = serverURL
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        guard let url = request.url, !url.hasOrigin(of: serverURL) else {
            completionHandler(request)
            return
        }
        var request = request
        request.setValue(nil, forHTTPHeaderField: "x-user-id")
        request.setValue(nil, forHTTPHeaderField: "x-auth-token")
        completionHandler(request)
    }
}

private extension URL {
    func hasOrigin(of other: URL) -> Bool {
        scheme?.lowercased() == other.scheme?.lowercased()
            && host?.lowercased() == other.host?.lowercased()
            && effectivePort == other.effectivePort
    }

    var effectivePort: Int? {
        port ?? (scheme?.lowercased() == "https" ? 443 : scheme?.lowercased() == "http" ? 80 : nil)
    }
}

private extension String {
    func trimmingSuffix(_ suffix: String) -> String {
        var trimmed = self
        while trimmed.hasSuffix(suffix) {
            trimmed.removeLast(suffix.count)
        }
        return trimmed
    }
}
