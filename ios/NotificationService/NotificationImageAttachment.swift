import Foundation
import UniformTypeIdentifiers
import UserNotifications

enum NotificationImageAttachment {
    static func download(imagePath: String, server: String, credentials: Credentials, completion: @escaping (UNNotificationAttachment?) -> Void) {
        guard let imageURL = URL(string: server + imagePath) else {
            completion(nil)
            return
        }

        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 15
        let session = URLSession(configuration: config)

        var request = URLRequest(url: imageURL)
        request.addValue(Bundle.userAgent, forHTTPHeaderField: "User-Agent")
        request.addValue(credentials.userId, forHTTPHeaderField: "x-user-id")
        request.addValue(credentials.userToken, forHTTPHeaderField: "x-auth-token")

        let task = session.downloadTask(with: request) { location, response, error in
            guard error == nil,
                  let location = location,
                  let httpResponse = response as? HTTPURLResponse,
                  httpResponse.statusCode == 200,
                  let mimeType = httpResponse.mimeType,
                  let imageType = UTType(mimeType: mimeType),
                  imageType.conforms(to: .image) else {
                completion(nil)
                return
            }
            completion(makeAttachment(from: location, imageType: imageType))
        }
        task.resume()
    }

    private static func makeAttachment(from location: URL, imageType: UTType) -> UNNotificationAttachment? {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let fileURL = directory.appendingPathComponent("image").appendingPathExtension(for: imageType)
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try FileManager.default.moveItem(at: location, to: fileURL)
            return try UNNotificationAttachment(
                identifier: "image",
                url: fileURL,
                options: [UNNotificationAttachmentOptionsTypeHintKey: imageType.identifier]
            )
        } catch {
            return nil
        }
    }
}
