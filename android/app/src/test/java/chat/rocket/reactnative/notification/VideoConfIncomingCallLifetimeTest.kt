package chat.rocket.reactnative.notification

import android.app.NotificationManager
import android.content.Context
import android.os.Bundle
import androidx.core.app.NotificationCompat
import com.google.gson.Gson
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
class VideoConfIncomingCallLifetimeTest {

    private val context: Context = RuntimeEnvironment.getApplication()
    private val manager get() = context.getSystemService(NotificationManager::class.java)

    private val ejsonJson = """
        {"notificationType":"videoconf","rid":"ROOM_ID","host":"https://open.rocket.chat",
         "callId":"CALL_ID","caller":{"_id":"CALLER_ID","name":"Caller"}}
    """.trimIndent()

    @Before
    fun setUp() {
        manager.cancelAll()
    }

    private fun postIncomingCall() {
        val bundle = Bundle().apply { putString("ejson", ejsonJson) }
        val ejson = Gson().fromJson(ejsonJson, Ejson::class.java)
        VideoConfNotification(context).showIncomingCall(bundle, ejson)
    }

    @Test
    @Config(sdk = [34])
    fun `ringing video call notification goes away by itself when nobody answers`() {
        postIncomingCall()

        assertEquals(30_000L, manager.activeNotifications.single().notification.timeoutAfter)
    }

    @Test
    @Config(sdk = [25])
    fun `keeps the ringing video call on Android versions without notification channels`() {
        postIncomingCall()
        manager.notify(
            1,
            NotificationCompat.Builder(context, "messages")
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("Message")
                .build()
        )

        VideoConfNotification.cancelAllExceptIncomingCall(context)

        assertEquals(listOf("Incoming call"), manager.activeNotifications.map { it.notification.extras.getString("android.title") })
    }
}
