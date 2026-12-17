package chat.rocket.reactnative.notification

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.os.Bundle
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
@Config(sdk = [28])
class VideoConfNotificationTest {

    private lateinit var context: Context
    private lateinit var notification: Notification

    @Before
    fun setUp() {
        context = RuntimeEnvironment.getApplication()
        notification = showCall("room-1", "caller-1", "call-1")
    }

    private fun showCall(rid: String, callerId: String, callId: String): Notification {
        val ejson = Ejson().apply {
            this.rid = rid
            host = "https://open.rocket.chat"
            this.callId = callId
            notificationType = "videoconf"
            caller = Ejson.Caller().apply {
                _id = callerId
                name = "Caller"
            }
        }
        val bundle = Bundle().apply { putString("ejson", "{\"notificationType\":\"videoconf\"}") }

        VideoConfNotification(context).showIncomingCall(bundle, ejson)

        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val id = (rid + callerId).replace(Regex("[^A-Za-z0-9]"), "").hashCode()
        return shadowOf(manager).getNotification(id)
    }

    @Test
    fun `full-screen intent carries no call data so Android firing it does not answer`() {
        val intent = shadowOf(notification.fullScreenIntent).savedIntent

        assertNull(intent.getStringExtra("event"))
        assertNull(intent.getStringExtra("ejson"))
        assertNull(intent.getStringExtra("notificationType"))
    }

    @Test
    fun `another call's content intent never fills this call's full-screen intent`() {
        // "roomAcaller4".hashCode() == "roomAcaller1".hashCode() + 3, the full-screen request code of the first call
        val first = showCall("roomA", "caller1", "callA")
        showCall("roomA", "caller4", "callB")

        val intent = shadowOf(first.fullScreenIntent).savedIntent

        assertNull(intent.getStringExtra("event"))
        assertNull(intent.getStringExtra("callId"))
    }

    @Test
    fun `tapping the notification still opens the call`() {
        val intent = shadowOf(notification.contentIntent).savedIntent

        assertEquals("default", intent.getStringExtra("event"))
        assertEquals("videoconf", intent.getStringExtra("notificationType"))
        assertNotNull(intent.getStringExtra("ejson"))
    }
}
