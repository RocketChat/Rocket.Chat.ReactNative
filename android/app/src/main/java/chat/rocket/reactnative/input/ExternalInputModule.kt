package chat.rocket.reactnative.input

import android.content.ComponentCallbacks
import android.content.res.Configuration
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class ExternalInputModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    private var lastKnownConnected = isConnected(reactContext.resources.configuration)

    private val configurationCallbacks = object : ComponentCallbacks {
        override fun onConfigurationChanged(newConfig: Configuration) {
            val connected = isConnected(newConfig)
            if (connected == lastKnownConnected) return
            lastKnownConnected = connected
            if (reactApplicationContext.hasActiveReactInstance()) {
                reactApplicationContext
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit(KEYBOARD_CHANGED_EVENT, connected)
            }
        }

        @Deprecated("Deprecated in Java")
        override fun onLowMemory() = Unit
    }

    override fun getName(): String = "ExternalInput"

    override fun initialize() {
        super.initialize()
        reactApplicationContext.applicationContext.registerComponentCallbacks(configurationCallbacks)
        lastKnownConnected = isConnected(reactApplicationContext.resources.configuration)
    }

    override fun invalidate() {
        reactApplicationContext.applicationContext.unregisterComponentCallbacks(configurationCallbacks)
        super.invalidate()
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun isExternalKeyboardConnected(): Boolean = isConnected(reactApplicationContext.resources.configuration)

    @ReactMethod
    fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) = Unit

    @ReactMethod
    fun removeListeners(@Suppress("UNUSED_PARAMETER") count: Double) = Unit

    private fun isConnected(config: Configuration): Boolean =
        config.keyboard == Configuration.KEYBOARD_QWERTY &&
            config.hardKeyboardHidden == Configuration.HARDKEYBOARDHIDDEN_NO

    companion object {
        const val KEYBOARD_CHANGED_EVENT = "externalKeyboardChanged"
    }
}
