package chat.rocket.reactnative.notification

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Bundle
import androidx.core.app.NotificationCompat
import com.google.gson.Gson
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class VideoConfNotificationDismissTest {

    private val context: Context = RuntimeEnvironment.getApplication()
    private val manager get() = context.getSystemService(NotificationManager::class.java)

    private val ejsonJson = """
        {"notificationType":"videoconf","rid":"ROOM_ID","host":"https://open.rocket.chat",
         "callId":"CALL_ID","caller":{"_id":"CALLER_ID","name":"Caller"}}
    """.trimIndent()

    @Before
    fun setUp() {
        manager.cancelAll()
        manager.createNotificationChannel(NotificationChannel("messages", "Messages", NotificationManager.IMPORTANCE_HIGH))
    }

    private fun postIncomingCall() {
        val bundle = Bundle().apply { putString("ejson", ejsonJson) }
        val ejson = Gson().fromJson(ejsonJson, Ejson::class.java)
        VideoConfNotification(context).showIncomingCall(bundle, ejson)
    }

    private fun postMessage(id: Int) {
        val notification = NotificationCompat.Builder(context, "messages")
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Message $id")
            .build()
        manager.notify(id, notification)
    }

    private fun activeChannels() = manager.activeNotifications.map { it.notification.channelId }

    @Test
    fun `keeps the ringing video call and removes the other notifications`() {
        postIncomingCall()
        postMessage(1)
        postMessage(2)

        VideoConfNotification.cancelAllExceptIncomingCall(context)

        assertEquals(listOf(VideoConfNotification.CHANNEL_ID), activeChannels())
    }

    @Test
    fun `removes every notification when no video call is ringing`() {
        postMessage(1)
        postMessage(2)

        VideoConfNotification.cancelAllExceptIncomingCall(context)

        assertTrue(activeChannels().isEmpty())
    }
}
