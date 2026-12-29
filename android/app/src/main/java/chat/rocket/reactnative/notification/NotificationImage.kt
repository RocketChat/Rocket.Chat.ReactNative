package chat.rocket.reactnative.notification

import android.content.Context
import android.net.Uri
import android.util.Base64
import android.util.Log
import androidx.core.content.FileProvider
import com.facebook.react.modules.network.OkHttpClientProvider
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import java.io.File
import java.io.IOException
import java.security.DigestOutputStream
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.CipherInputStream
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

class NotificationImageProvider : FileProvider()

data class NotificationImage(val file: File, val mimeType: String)

data class EncryptedImage(val path: String, val mimeType: String, val key: String, val iv: String, val sha256: String)

object NotificationImages {
    private const val TAG = "RocketChat.NotifImage"
    private const val DIRECTORY = "notification-images"

    private val client: OkHttpClient by lazy {
        OkHttpClientProvider.createClient().newBuilder()
            .callTimeout(5, TimeUnit.SECONDS)
            .build()
    }

    @JvmStatic
    fun download(context: Context, ejson: Ejson, encryptedImage: EncryptedImage?): NotificationImage? {
        val imagePath = encryptedImage?.path ?: ejson.imageUrl ?: return null
        val serverURL = ejson.serverURL() ?: return null
        val userId = ejson.userId()
        val token = ejson.token()
        if (userId.isEmpty() || token.isEmpty()) {
            return null
        }
        return download(client, serverURL, imagePath, userId, token, directory(context), encryptedImage)
    }

    fun download(
        client: OkHttpClient,
        serverURL: String,
        imagePath: String,
        userId: String,
        token: String,
        directory: File,
        encryptedImage: EncryptedImage?
    ): NotificationImage? {
        val server = serverURL.toHttpUrlOrNull() ?: return null
        val url = resolveImageURL(server, serverURL, imagePath) ?: return null
        val authenticatedClient = client.newBuilder()
            .addNetworkInterceptor(CredentialsInterceptor(server, userId, token))
            .build()
        val download = fetch(authenticatedClient, url, directory) ?: return null
        if (encryptedImage != null) {
            val decrypted = decrypt(download.file, encryptedImage)
            download.file.delete()
            return decrypted
        }
        if (!download.mimeType.startsWith("image/")) {
            download.file.delete()
            return null
        }
        return download
    }

    private fun resolveImageURL(server: HttpUrl, serverURL: String, imagePath: String): HttpUrl? {
        if (!imagePath.startsWith("/") || imagePath.startsWith("//")) {
            return null
        }
        val url = (serverURL.trimEnd('/') + imagePath).toHttpUrlOrNull() ?: return null
        return url.takeIf { it.username.isEmpty() && it.password.isEmpty() && it.hasOriginOf(server) }
    }

    private fun HttpUrl.hasOriginOf(other: HttpUrl) = scheme == other.scheme && host == other.host && port == other.port

    private class CredentialsInterceptor(
        private val server: HttpUrl,
        private val userId: String,
        private val token: String
    ) : Interceptor {
        override fun intercept(chain: Interceptor.Chain): Response {
            val request = chain.request()
            if (!request.url.hasOriginOf(server)) {
                return chain.proceed(request)
            }
            return chain.proceed(
                request.newBuilder()
                    .header("x-user-id", userId)
                    .header("x-auth-token", token)
                    .build()
            )
        }
    }

    private fun fetch(client: OkHttpClient, url: HttpUrl, directory: File): NotificationImage? {
        val request = Request.Builder()
            .url(url)
            .header("User-Agent", NotificationHelper.getUserAgent())
            .build()

        val file = File(directory, UUID.randomUUID().toString())
        return try {
            client.newCall(request).execute().use { response ->
                val body = response.body
                if (!response.isSuccessful || body == null) {
                    return null
                }
                val mimeType = body.contentType()?.let { "${it.type}/${it.subtype}" } ?: ""
                directory.mkdirs()
                file.outputStream().use { output -> body.byteStream().copyTo(output) }
                NotificationImage(file, mimeType)
            }
        } catch (e: IOException) {
            Log.w(TAG, "Failed to download notification image", e)
            file.delete()
            null
        }
    }

    private fun decrypt(encryptedFile: File, encryptedImage: EncryptedImage): NotificationImage? {
        val file = File(encryptedFile.parentFile, UUID.randomUUID().toString())
        return try {
            val cipher = Cipher.getInstance("AES/CTR/NoPadding")
            val key = Base64.decode(encryptedImage.key, Base64.URL_SAFE or Base64.NO_WRAP)
            val iv = Base64.decode(encryptedImage.iv, Base64.NO_WRAP)
            cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), IvParameterSpec(iv))
            val digest = MessageDigest.getInstance("SHA-256")
            CipherInputStream(encryptedFile.inputStream(), cipher).use { input ->
                DigestOutputStream(file.outputStream(), digest).use { output -> input.copyTo(output) }
            }
            val checksum = digest.digest().joinToString("") { "%02x".format(it) }
            if (!checksum.equals(encryptedImage.sha256, ignoreCase = true)) {
                file.delete()
                return null
            }
            NotificationImage(file, encryptedImage.mimeType)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to decrypt notification image", e)
            file.delete()
            null
        }
    }

    @JvmStatic
    fun contentUri(context: Context, file: File): Uri =
        FileProvider.getUriForFile(context, "${context.packageName}.notificationimages", file)

    private fun directory(context: Context) = File(context.cacheDir, DIRECTORY)
}
