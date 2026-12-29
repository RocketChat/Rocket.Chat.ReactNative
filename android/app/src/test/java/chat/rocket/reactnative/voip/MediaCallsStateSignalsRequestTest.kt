package chat.rocket.reactnative.voip

import chat.rocket.reactnative.voip.MediaCallsStateSignalsRequest.CallState
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class MediaCallsStateSignalsRequestTest {

    private fun state(json: String) = MediaCallsStateSignalsRequest.callState(JSONArray(json), "c1", "me")

    @Test
    fun `a call with no notification signal is ringing`() {
        assertEquals(CallState.RINGING, state("""[{"type":"new","callId":"c1"},{"type":"remote-sdp","callId":"c1"}]"""))
    }

    @Test
    fun `a hung-up call has no signals`() {
        assertEquals(CallState.ENDED, state("[]"))
    }

    @Test
    fun `signals of another call do not count`() {
        assertEquals(CallState.ENDED, state("""[{"type":"new","callId":"c2"}]"""))
    }

    @Test
    fun `a hangup notification ends the call`() {
        assertEquals(CallState.ENDED, state("""[{"type":"new","callId":"c1"},{"type":"notification","callId":"c1","notification":"hangup","signedContractId":"me"}]"""))
    }

    @Test
    fun `a call accepted on another device ends here`() {
        assertEquals(CallState.ENDED, state("""[{"type":"new","callId":"c1"},{"type":"notification","callId":"c1","notification":"accepted","signedContractId":"other"}]"""))
        assertEquals(CallState.ENDED, state("""[{"type":"new","callId":"c1"},{"type":"notification","callId":"c1","notification":"active","signedContractId":"other"}]"""))
    }

    @Test
    fun `a call accepted on this device is left alone`() {
        assertEquals(CallState.ANSWERED_HERE, state("""[{"type":"new","callId":"c1"},{"type":"notification","callId":"c1","notification":"accepted","signedContractId":"me"}]"""))
        assertEquals(CallState.ANSWERED_HERE, state("""[{"type":"new","callId":"c1"},{"type":"notification","callId":"c1","notification":"active","signedContractId":"me"}]"""))
    }

    @Test
    fun `an unsigned accepted notification is left alone`() {
        assertEquals(CallState.ANSWERED_HERE, state("""[{"type":"new","callId":"c1"},{"type":"notification","callId":"c1","notification":"accepted"}]"""))
    }
}
