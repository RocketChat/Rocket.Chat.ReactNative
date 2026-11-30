package chat.rocket.pasteinput

import android.content.ClipData
import android.content.ClipDescription
import android.content.Context
import android.net.Uri
import android.webkit.MimeTypeMap
import java.io.File
import java.util.UUID

object PastedMedia {
  val MIME_TYPES = arrayOf("image/*", "video/*")
  private const val GENERIC_BINARY_MIME_TYPE = "application/octet-stream"
  private val TEXT_ITEM_MIME_TYPES = setOf(ClipDescription.MIMETYPE_TEXT_PLAIN, ClipDescription.MIMETYPE_TEXT_HTML)

  fun describesMedia(description: ClipDescription): Boolean =
    MIME_TYPES.any { description.hasMimeType(it) }

  private fun isMedia(mimeType: String): Boolean =
    MIME_TYPES.any { ClipDescription.compareMimeTypes(mimeType, it) }

  fun declaredMediaType(clip: ClipData): String? {
    val uriItemCount = (0 until clip.itemCount).count { clip.getItemAt(it).uri != null }
    if (uriItemCount != 1) {
      return null
    }
    val description = clip.description
    return (0 until description.mimeTypeCount)
      .map { description.getMimeType(it) }
      .filterNot { mimeType -> mimeType.endsWith("/*") || mimeType in TEXT_ITEM_MIME_TYPES }
      .distinct()
      .singleOrNull()
      ?.takeIf { isMedia(it) }
  }

  fun copyToCache(context: Context, uri: Uri, declaredMimeType: String?): Map<String, Any>? {
    val resolvedMimeType = context.contentResolver.getType(uri)?.takeUnless { it == GENERIC_BINARY_MIME_TYPE }
    val mimeType = (resolvedMimeType ?: declaredMimeType)?.takeIf { isMedia(it) } ?: return null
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
        "fileSize" to file.length()
      )
    } catch (error: Exception) {
      file.delete()
      null
    }
  }
}
