package chat.rocket.reactnative.notification

import android.app.NotificationManager
import android.content.Context
import androidx.core.app.NotificationCompat
import chat.rocket.reactnative.voip.VoipNotification
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactMethod

/**
 * Native module to expose push notification Intent data to JavaScript.
 * Used to retrieve pending notification data when the app opens from a notification tap.
 */
class PushNotificationModule(reactContext: ReactApplicationContext) : NativePushNotificationSpec(reactContext) {

    companion object {
        private const val PREFS_NAME = "RocketChatPrefs"
        private const val KEY_PENDING_NOTIFICATION = "pendingNotification"

        /**
         * Stores notification Intent data from a notification tap.
         * Called from MainActivity when receiving a notification Intent.
         * @throws Exception if storage fails
         */
        @JvmStatic
        fun storePendingNotification(context: Context, notificationJson: String) {
            try {
                val success = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putString(KEY_PENDING_NOTIFICATION, notificationJson)
                    .commit() // Use commit() instead of apply() to ensure synchronous write and catch errors
                
                if (!success) {
                    android.util.Log.e("RocketChat.PushNotificationModule", "Failed to store pending notification: commit() returned false")
                    throw RuntimeException("Failed to store pending notification")
                }
            } catch (e: Exception) {
                android.util.Log.e("RocketChat.PushNotificationModule", "Error storing pending notification: ${e.message}", e)
                throw e
            }
        }
    }

    /**
     * Gets any pending notification data from a notification tap.
     * Returns null if no pending notification.
     */
    @ReactMethod
    override fun getPendingNotification(promise: Promise) {
        try {
            val prefs = reactApplicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val notification = prefs.getString(KEY_PENDING_NOTIFICATION, null)

            // Clear the notification after reading
            notification?.let {
                prefs.edit().remove(KEY_PENDING_NOTIFICATION).apply()
            }

            promise.resolve(notification)
        } catch (e: Exception) {
            promise.reject("ERROR", e.message)
        }
    }

    /**
     * Clears any pending notification data.
     */
    @ReactMethod
    override fun clearPendingNotification() {
        try {
            reactApplicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .remove(KEY_PENDING_NOTIFICATION)
                .apply()
        } catch (e: Exception) {
            // Ignore errors
        }
    }

    /**
     * Cancels every notification this app posted except a ringing VoIP or video conference call,
     * which must stay until the call is answered, declined or times out.
     */
    @ReactMethod
    override fun dismissNotificationsExceptIncomingCalls(promise: Promise) {
        try {
            val manager = reactApplicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.activeNotifications
                .filter { NotificationCompat.getChannelId(it.notification) != VoipNotification.CHANNEL_ID }
                .filter { !it.notification.extras.getBoolean(VideoConfNotification.EXTRA_INCOMING_CALL) }
                .forEach { manager.cancel(it.tag, it.id) }
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("ERROR", e.message, e)
        }
    }
}
