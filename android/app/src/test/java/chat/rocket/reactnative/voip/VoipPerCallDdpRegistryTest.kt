package chat.rocket.reactnative.voip

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class VoipPerCallDdpRegistryTest {

    private fun registry(): Pair<MutableList<String>, VoipPerCallDdpRegistry<String>> {
        val released = mutableListOf<String>()
        return released to VoipPerCallDdpRegistry { released.add(it) }
    }

    @Test
    fun `stopClient removes only the named callId`() {
        val (released, reg) = registry()
        reg.putClient("callA", "clientA")
        reg.putClient("callB", "clientB")
        reg.stopClient("callA")
        assertEquals(listOf("clientA"), released)
        assertEquals(setOf("callB"), reg.clientIds())
        assertEquals("clientB", reg.clientFor("callB"))
        assertNull(reg.clientFor("callA"))
    }

    @Test
    fun `stopAllClients disconnects every entry`() {
        val (released, reg) = registry()
        reg.putClient("callA", "clientA")
        reg.putClient("callB", "clientB")
        reg.stopAllClients()
        assertEquals(2, released.size)
        assertTrue(released.containsAll(listOf("clientA", "clientB")))
        assertEquals(0, reg.clientCount())
        assertTrue(reg.clientIds().isEmpty())
    }

    @Test
    fun `starting a second listener for another callId does not release the first`() {
        val (released, reg) = registry()
        reg.putClient("callA", "clientA")
        reg.putClient("callB", "clientB")
        assertTrue(released.isEmpty())
        assertEquals(setOf("callA", "callB"), reg.clientIds())
    }

    @Test
    fun `putClient for the same callId releases the previous client`() {
        val (released, reg) = registry()
        reg.putClient("callA", "first")
        reg.putClient("callA", "second")
        assertEquals(listOf("first"), released)
        assertEquals("second", reg.clientFor("callA"))
    }

    @Test
    fun `subscribed state is per callId`() {
        val (_, reg) = registry()
        reg.putClient("callA", "a")
        reg.putClient("callB", "b")
        assertFalse(reg.isSubscribed("callA"))
        reg.markSubscribed("callA", "a")
        assertTrue(reg.isSubscribed("callA"))
        assertFalse(reg.isSubscribed("callB"))
    }

    @Test
    fun `stopClientIfCurrent removes the matching client`() {
        val (released, reg) = registry()
        reg.putClient("callA", "clientA")
        reg.markSubscribed("callA", "clientA")
        reg.stopClientIfCurrent("callA", "clientA")
        assertEquals(listOf("clientA"), released)
        assertNull(reg.clientFor("callA"))
        assertFalse(reg.isSubscribed("callA"))
    }

    @Test
    fun `stopClientIfCurrent keeps a replacement client`() {
        val (released, reg) = registry()
        reg.putClient("callA", "old")
        reg.putClient("callA", "new")
        reg.markSubscribed("callA", "new")
        released.clear()
        reg.stopClientIfCurrent("callA", "old")
        assertTrue(released.isEmpty())
        assertEquals("new", reg.clientFor("callA"))
        assertTrue(reg.isSubscribed("callA"))
    }

    @Test
    fun `markSubscribed only counts the registered client`() {
        val (_, reg) = registry()
        reg.putClient("callA", "new")
        reg.markSubscribed("callA", "old")
        assertFalse(reg.isSubscribed("callA"))
        reg.markSubscribed("callA", "new")
        assertTrue(reg.isSubscribed("callA"))
    }

    @Test
    fun `subscription clears on replacement and removal`() {
        val (_, reg) = registry()
        reg.putClient("callA", "first")
        reg.markSubscribed("callA", "first")
        reg.putClient("callA", "second")
        assertFalse(reg.isSubscribed("callA"))

        reg.markSubscribed("callA", "second")
        reg.stopClientIfCurrent("callA", "second")
        assertFalse(reg.isSubscribed("callA"))

        reg.putClient("callA", "third")
        reg.markSubscribed("callA", "third")
        reg.stopClient("callA")
        assertFalse(reg.isSubscribed("callA"))

        reg.putClient("callA", "fourth")
        reg.markSubscribed("callA", "fourth")
        reg.stopAllClients()
        assertFalse(reg.isSubscribed("callA"))
    }

    @Test
    fun `stopAllClients tolerates a release that re-enters the registry`() {
        lateinit var reg: VoipPerCallDdpRegistry<String>
        val released = mutableListOf<String>()
        reg = VoipPerCallDdpRegistry { client ->
            released.add(client)
            reg.stopClientIfCurrent(client.removePrefix("client"), client)
        }
        reg.putClient("A", "clientA")
        reg.putClient("B", "clientB")
        reg.stopAllClients()
        assertEquals(listOf("clientA", "clientB"), released.sorted())
        assertEquals(0, reg.clientCount())
    }
}
