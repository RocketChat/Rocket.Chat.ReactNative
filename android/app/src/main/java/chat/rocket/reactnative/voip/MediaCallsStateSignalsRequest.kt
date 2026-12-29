package chat.rocket.reactnative.voip

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import chat.rocket.reactnative.notification.Ejson
import com.facebook.react.modules.network.OkHttpClientProvider
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/** `GET /api/v1/media-calls.stateSignals`: the signals the server would replay for the user's live calls. */
object MediaCallsStateSignalsRequest {
    private const val TAG = "RocketChat.MediaCallsStateSignalsRequest"
    private val httpClient: OkHttpClient by lazy {
        OkHttpClientProvider.createClient().newBuilder()
            .callTimeout(10, TimeUnit.SECONDS)
            .build()
    }
    private val mainHandler = Handler(Looper.getMainLooper())

    /** [onResult] runs on the main thread with the signals, or null when the request failed. */
    fun fetch(host: String, contractId: String, onResult: (JSONArray?) -> Unit) {
        val ejson = Ejson().apply { this.host = host }
        val userId = ejson.userId()
        val token = ejson.token()
        if (userId.isNullOrEmpty() || token.isNullOrEmpty()) {
            mainHandler.post { onResult(null) }
            return
        }

        val url = Uri.parse("${host.removeSuffix("/")}/api/v1/media-calls.stateSignals")
            .buildUpon()
            .appendQueryParameter("contractId", contractId)
            .build()
            .toString()
        val request = Request.Builder()
            .header("x-user-id", userId)
            .header("x-auth-token", token)
            .url(url)
            .get()
            .build()

        httpClient.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                Log.e(TAG, "stateSignals failed: ${e.message}")
                mainHandler.post { onResult(null) }
            }

            override fun onResponse(call: Call, response: okhttp3.Response) {
                val signals = response.use {
                    if (!it.isSuccessful) return@use null
                    runCatching { JSONObject(it.body?.string().orEmpty()).optJSONArray("signals") }.getOrNull()
                }
                mainHandler.post { onResult(signals) }
            }
        })
    }

    enum class CallState { RINGING, ENDED, ANSWERED_HERE }

    /**
     * The server replays nothing for a hung-up call, and adds a `notification` signal once the call
     * is accepted or active, signed by the device that answered it.
     */
    fun callState(signals: JSONArray, callId: String, contractId: String): CallState {
        val forCall = (0 until signals.length())
            .mapNotNull { signals.optJSONObject(it) }
            .filter { it.optString("callId") == callId }
        if (forCall.isEmpty()) return CallState.ENDED
        val notifications = forCall.filter { it.optString("type") == "notification" }
        if (notifications.isEmpty()) return CallState.RINGING
        val endedOrElsewhere = notifications.any {
            val signer = it.optString("signedContractId")
            it.optString("notification") == "hangup" || (signer.isNotEmpty() && signer != contractId)
        }
        return if (endedOrElsewhere) CallState.ENDED else CallState.ANSWERED_HERE
    }
}
