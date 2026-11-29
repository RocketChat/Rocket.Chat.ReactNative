package chat.rocket.pasteinput

import android.content.ClipDescription
import android.content.Context
import android.net.Uri
import android.webkit.MimeTypeMap
import java.io.File
import java.util.UUID

object PastedMedia {
  val MIME_TYPES = arrayOf("image/*", "video/*")

  fun describesMedia(description: ClipDescription): Boolean =
    MIME_TYPES.any { description.hasMimeType(it) }

  fun copyToCache(context: Context, uri: Uri): Map<String, Any>? {
    val mimeType = context.contentResolver.getType(uri)
    if (mimeType == null || MIME_TYPES.none { ClipDescription.compareMimeTypes(mimeType, it) }) {
      return null
    }
    val fileExtension = MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType) ?: return null
    val directory = File(context.cacheDir, "PastedMedia").apply { mkdirs() }
    val fileName = "${UUID.randomUUID()}.$fileExtension"
    val file = File(directory, fileName)
    return try {
      val input = context.contentResolver.openInputStream(uri) ?: return null
      input.use { source -> file.outputStream().use { source.copyTo(it) } }
      mapOf(
        "uri" to Uri.fromFile(file).toString(),
        "type" to mimeType,
        "fileName" to fileName,
        "fileSize" to file.length().toInt()
      )
    } catch (error: Exception) {
      file.delete()
      null
    }
  }
}
