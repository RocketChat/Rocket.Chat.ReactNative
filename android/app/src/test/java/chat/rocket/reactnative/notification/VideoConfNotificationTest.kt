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

        val ejson = Ejson().apply {
            rid = "room-1"
            host = "https://open.rocket.chat"
            callId = "call-1"
            notificationType = "videoconf"
            caller = Ejson.Caller().apply {
                _id = "caller-1"
                name = "Caller"
            }
        }
        val bundle = Bundle().apply { putString("ejson", "{\"notificationType\":\"videoconf\"}") }

        VideoConfNotification(context).showIncomingCall(bundle, ejson)

        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        notification = shadowOf(manager).allNotifications.single()
    }

    @Test
    fun `full-screen intent carries no call data so Android firing it does not answer`() {
        val intent = shadowOf(notification.fullScreenIntent).savedIntent

        assertNull(intent.getStringExtra("event"))
        assertNull(intent.getStringExtra("ejson"))
        assertNull(intent.getStringExtra("notificationType"))
    }

    @Test
    fun `tapping the notification still opens the call`() {
        val intent = shadowOf(notification.contentIntent).savedIntent

        assertEquals("default", intent.getStringExtra("event"))
        assertEquals("videoconf", intent.getStringExtra("notificationType"))
        assertNotNull(intent.getStringExtra("ejson"))
    }
}
