package chat.rocket.reactnative.notification

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.os.Bundle
import com.google.gson.Gson
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class VideoConfNotificationTest {

    private val context: Context = RuntimeEnvironment.getApplication()
    private val prefs get() = context.getSharedPreferences("RocketChatPrefs", Context.MODE_PRIVATE)

    private val ejsonJson = """
        {"notificationType":"videoconf","rid":"ROOM_ID","host":"https://open.rocket.chat",
         "callId":"CALL_ID","caller":{"_id":"CALLER_ID","name":"Caller"}}
    """.trimIndent()

    @Before
    fun setUp() {
        prefs.edit().clear().commit()
    }

    private fun postIncomingCall(): Notification {
        val bundle = Bundle().apply { putString("ejson", ejsonJson) }
        val ejson = Gson().fromJson(ejsonJson, Ejson::class.java)
        VideoConfNotification(context).showIncomingCall(bundle, ejson)
        val manager = context.getSystemService(NotificationManager::class.java)
        return shadowOf(manager).allNotifications.single()
    }

    private fun open(pendingIntent: PendingIntent) {
        NotificationIntentHandler.handleIntent(context, shadowOf(pendingIntent).savedIntent)
    }

    private fun action(notification: Notification, title: String): PendingIntent =
        notification.actions.single { it.title == title }.actionIntent

    @Test
    fun `full-screen intent does not answer the call`() {
        open(postIncomingCall().fullScreenIntent)

        assertNull(prefs.getString("pendingNotification", null))
        assertNull(prefs.getString("videoConfAction", null))
    }

    @Test
    fun `tapping the notification body still opens the call notification`() {
        open(postIncomingCall().contentIntent)

        val pending = prefs.getString("pendingNotification", null)
        assertNotNull(pending)
        assertEquals(ejsonJson, JSONObject(pending!!).getString("ejson"))
    }

    @Test
    fun `accept action still answers the call`() {
        open(action(postIncomingCall(), "Accept"))

        val pending = prefs.getString("videoConfAction", null)
        assertNotNull(pending)
        assertEquals("accept", JSONObject(pending!!).getString("event"))
        assertEquals("CALL_ID", JSONObject(pending).getString("callId"))
    }
}
