package chat.rocket.reactnative.notification

import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class NotificationImagesTest {

    @get:Rule
    val temporaryFolder = TemporaryFolder()

    private val server = MockWebServer()
    private val client = OkHttpClient()
    private val imageBytes = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47)

    @Before
    fun setUp() {
        server.start()
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    private val plainImageBytes = hexToBytes("89504e470d0a1a0a303132333435363738394142434445464748494a")
    private val encryptedImageBytes = hexToBytes("1b5083ca2e9c9ac16a58d46774075523f2663a02b26e718729ef1c6b")
    private val encryptedImage = EncryptedImage(
        path = "/file-upload/file-id/hashed-name",
        mimeType = "image/png",
        key = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8",
        iv = "8PHy8/T19vf4+fr7/P3+/w==",
        sha256 = "f6588b85abb94c55c4c6fdf19e5f75d810c977321fb6f682628831889d01be43"
    )

    private fun hexToBytes(hex: String) = hex.chunked(2).map { it.toInt(16).toByte() }.toByteArray()

    private fun download(
        encryptedImage: EncryptedImage? = null,
        imagePath: String = "/file-upload/thumb-id/photo.png"
    ) = NotificationImages.download(
        client,
        server.url("/").toString(),
        imagePath,
        "user-id",
        "auth-token",
        temporaryFolder.root,
        encryptedImage
    )

    private fun enqueueEncryptedImage() {
        server.enqueue(
            MockResponse().setHeader("Content-Type", "application/octet-stream").setBody(Buffer().write(encryptedImageBytes))
        )
    }

    @Test
    fun `downloads the image with the user's credentials`() {
        server.enqueue(MockResponse().setHeader("Content-Type", "image/png").setBody(Buffer().write(imageBytes)))

        val image = download()!!

        val request = server.takeRequest()
        assertEquals("/file-upload/thumb-id/photo.png", request.path)
        assertEquals("user-id", request.getHeader("x-user-id"))
        assertEquals("auth-token", request.getHeader("x-auth-token"))
        assertTrue(request.getHeader("User-Agent")!!.startsWith("RC Mobile"))
        assertEquals("image/png", image.mimeType)
        assertEquals(temporaryFolder.root, image.file.parentFile)
        assertArrayEquals(imageBytes, image.file.readBytes())
    }

    @Test
    fun `ignores a response that is not an image`() {
        server.enqueue(MockResponse().setHeader("Content-Type", "text/html").setBody("<html>login</html>"))

        assertNull(download())
        assertTrue(temporaryFolder.root.listFiles()!!.isEmpty())
    }

    @Test
    fun `ignores a failed response`() {
        server.enqueue(MockResponse().setResponseCode(403).setHeader("Content-Type", "image/png"))

        assertNull(download())
    }

    @Test
    fun `ignores an unreachable server`() {
        server.shutdown()

        assertNull(download())
    }

    @Test
    fun `decrypts an end-to-end encrypted image`() {
        enqueueEncryptedImage()

        val image = download(encryptedImage)!!

        assertEquals("image/png", image.mimeType)
        assertArrayEquals(plainImageBytes, image.file.readBytes())
        assertEquals(listOf(image.file), temporaryFolder.root.listFiles()!!.toList())
    }

    @Test
    fun `ignores an encrypted image whose checksum does not match`() {
        enqueueEncryptedImage()

        assertNull(download(encryptedImage.copy(sha256 = "0".repeat(64))))
        assertTrue(temporaryFolder.root.listFiles()!!.isEmpty())
    }

    @Test
    fun `ignores an encrypted image with the wrong key`() {
        enqueueEncryptedImage()

        assertNull(download(encryptedImage.copy(key = "HyAhIiMkJSYnKCkqKywtLi8wMTIzNDU2Nzg5Ojs8PT4")))
        assertTrue(temporaryFolder.root.listFiles()!!.isEmpty())
    }

    @Test
    fun `rejects an image path that changes the host`() {
        listOf("@attacker.example/photo.png", "//attacker.example/photo.png", "photo.png").forEach { imagePath ->
            assertNull(download(imagePath = imagePath))
        }
        assertEquals(0, server.requestCount)
    }

    @Test
    fun `keeps the credentials on a redirect within the server`() {
        server.enqueue(MockResponse().setResponseCode(302).setHeader("Location", "/file-upload/redirected.png"))
        server.enqueue(MockResponse().setHeader("Content-Type", "image/png").setBody(Buffer().write(imageBytes)))

        download()!!

        server.takeRequest()
        val redirected = server.takeRequest()
        assertEquals("/file-upload/redirected.png", redirected.path)
        assertEquals("auth-token", redirected.getHeader("x-auth-token"))
    }

    @Test
    fun `drops the credentials on a redirect to another origin`() {
        val storage = MockWebServer()
        storage.start()
        try {
            storage.enqueue(MockResponse().setHeader("Content-Type", "image/png").setBody(Buffer().write(imageBytes)))
            server.enqueue(MockResponse().setResponseCode(302).setHeader("Location", storage.url("/bucket/photo.png").toString()))

            val image = download()!!

            assertEquals("auth-token", server.takeRequest().getHeader("x-auth-token"))
            val redirected = storage.takeRequest()
            assertNull(redirected.getHeader("x-user-id"))
            assertNull(redirected.getHeader("x-auth-token"))
            assertArrayEquals(imageBytes, image.file.readBytes())
        } finally {
            storage.shutdown()
        }
    }

    @Test
    fun `deletes the partial file when the download breaks off`() {
        server.enqueue(
            MockResponse()
                .setHeader("Content-Type", "image/png")
                .setBody(Buffer().write(ByteArray(64 * 1024)))
                .setSocketPolicy(SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY)
        )

        assertNull(download())
        assertTrue(temporaryFolder.root.listFiles()!!.isEmpty())
    }
}
