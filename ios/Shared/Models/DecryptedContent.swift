//
//  DecryptedContent.swift
//  RocketChatRN
//
//  Created by Diego Mello on 9/13/24.
//  Copyright © 2024 Facebook. All rights reserved.
//

import Foundation

struct DecryptedContent: Codable {
    let msg: String
    let attachments: [DecryptedAttachment]?

    init(msg: String, attachments: [DecryptedAttachment]? = nil) {
        self.msg = msg
        self.attachments = attachments
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        msg = try container.decode(String.self, forKey: .msg)
        attachments = try? container.decodeIfPresent([DecryptedAttachment].self, forKey: .attachments)
    }

    var encryptedImage: EncryptedImage? {
        guard let attachment = attachments?.first,
              let path = attachment.imageUrl,
              let mimeType = attachment.imageType, mimeType.hasPrefix("image/"),
              let encryption = attachment.encryption,
              let sha256 = attachment.hashes?.sha256 else {
            return nil
        }
        return EncryptedImage(path: path, mimeType: mimeType, key: encryption.key.k, iv: encryption.iv, sha256: sha256)
    }
}

struct DecryptedAttachment: Codable {
    let imageUrl: String?
    let imageType: String?
    let encryption: FileEncryption?
    let hashes: FileHashes?

    enum CodingKeys: String, CodingKey {
        case imageUrl = "image_url"
        case imageType = "image_type"
        case encryption
        case hashes
    }
}

struct FileEncryption: Codable {
    struct Key: Codable {
        let k: String
    }

    let key: Key
    let iv: String
}

struct FileHashes: Codable {
    let sha256: String
}

struct EncryptedImage {
    let path: String
    let mimeType: String
    let key: String
    let iv: String
    let sha256: String
}
