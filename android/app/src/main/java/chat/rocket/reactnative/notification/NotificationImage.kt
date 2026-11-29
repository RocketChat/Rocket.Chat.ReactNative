package chat.rocket.reactnative.notification

import android.content.Context
import android.net.Uri
import android.util.Log
import androidx.core.content.FileProvider
import com.facebook.react.modules.network.OkHttpClientProvider
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit

class NotificationImageProvider : FileProvider()

data class NotificationImage(val file: File, val mimeType: String)

object NotificationImages {
    private const val TAG = "RocketChat.NotifImage"
    private const val DIRECTORY = "notification-images"

    private val client: OkHttpClient by lazy {
        OkHttpClientProvider.createClient().newBuilder()
            .callTimeout(5, TimeUnit.SECONDS)
            .build()
    }

    @JvmStatic
    fun download(context: Context, ejson: Ejson): NotificationImage? {
        val imagePath = ejson.imageUrl ?: return null
        val serverURL = ejson.serverURL() ?: return null
        val userId = ejson.userId()
        val token = ejson.token()
        if (userId.isEmpty() || token.isEmpty()) {
            return null
        }
        return download(client, serverURL + imagePath, userId, token, directory(context))
    }

    fun download(client: OkHttpClient, url: String, userId: String, token: String, directory: File): NotificationImage? {
        val request = try {
            Request.Builder()
                .url(url)
                .header("x-user-id", userId)
                .header("x-auth-token", token)
                .header("User-Agent", NotificationHelper.getUserAgent())
                .build()
        } catch (e: IllegalArgumentException) {
            Log.w(TAG, "Invalid image URL", e)
            return null
        }

        return try {
            client.newCall(request).execute().use { response ->
                val body = response.body
                val mimeType = body?.contentType()?.let { "${it.type}/${it.subtype}" }
                if (!response.isSuccessful || body == null || mimeType == null || !mimeType.startsWith("image/")) {
                    return null
                }
                directory.mkdirs()
                val file = File(directory, UUID.randomUUID().toString())
                file.outputStream().use { output -> body.byteStream().copyTo(output) }
                NotificationImage(file, mimeType)
            }
        } catch (e: IOException) {
            Log.w(TAG, "Failed to download notification image", e)
            null
        }
    }

    @JvmStatic
    fun contentUri(context: Context, file: File): Uri =
        FileProvider.getUriForFile(context, "${context.packageName}.notificationimages", file)

    private fun directory(context: Context) = File(context.cacheDir, DIRECTORY)
}
