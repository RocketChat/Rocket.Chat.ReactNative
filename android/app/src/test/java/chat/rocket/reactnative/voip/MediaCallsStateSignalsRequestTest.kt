package chat.rocket.reactnative.voip

import org.json.JSONArray
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class MediaCallsStateSignalsRequestTest {

    private fun signals(json: String) = JSONArray(json)

    @Test
    fun `a call with only its new signal is ringing`() {
        val s = signals("""[{"type":"new","callId":"c1"},{"type":"remote-sdp","callId":"c1"}]""")
        assertTrue(MediaCallsStateSignalsRequest.isRinging(s, "c1"))
    }

    @Test
    fun `a hung-up call has no signals`() {
        assertFalse(MediaCallsStateSignalsRequest.isRinging(signals("[]"), "c1"))
    }

    @Test
    fun `an accepted or active call is not ringing`() {
        val accepted = signals("""[{"type":"new","callId":"c1"},{"type":"notification","callId":"c1","notification":"accepted"}]""")
        val active = signals("""[{"type":"new","callId":"c1"},{"type":"notification","callId":"c1","notification":"active"}]""")
        assertFalse(MediaCallsStateSignalsRequest.isRinging(accepted, "c1"))
        assertFalse(MediaCallsStateSignalsRequest.isRinging(active, "c1"))
    }

    @Test
    fun `signals of another call do not count`() {
        val s = signals("""[{"type":"new","callId":"c2"}]""")
        assertFalse(MediaCallsStateSignalsRequest.isRinging(s, "c1"))
    }
}
