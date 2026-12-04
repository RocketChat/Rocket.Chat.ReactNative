package chat.rocket.reactnative.voip

import android.app.NotificationManager
import android.content.Context
import android.os.Build

fun Context.canUseFullScreenIntent(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true
    return getSystemService(NotificationManager::class.java)?.canUseFullScreenIntent() ?: false
}
