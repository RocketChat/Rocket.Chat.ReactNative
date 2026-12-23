package chat.rocket.reactnative.voip

/**
 * Per-call DDP client slots: each [callId] maps to at most one [DDPClient] in production.
 * Isolates teardown so a busy-call reject (call B) does not disconnect call A's listener.
 */
internal class VoipPerCallDdpRegistry<T : Any>(
    private val releaseClient: (T) -> Unit
) {
    private val lock = Any()
    private val clients = mutableMapOf<String, T>()
    private val subscribedCallIds = mutableSetOf<String>()

    fun clientFor(callId: String): T? = synchronized(lock) { clients[callId] }

    fun isSubscribed(callId: String): Boolean = synchronized(lock) { subscribedCallIds.contains(callId) }

    fun putClient(callId: String, client: T) {
        synchronized(lock) {
            clients.remove(callId)?.let(releaseClient)
            clients[callId] = client
            subscribedCallIds.remove(callId)
        }
    }

    fun markSubscribed(callId: String, client: T) {
        synchronized(lock) {
            if (clients[callId] === client) {
                subscribedCallIds.add(callId)
            }
        }
    }

    fun stopClient(callId: String) {
        synchronized(lock) {
            subscribedCallIds.remove(callId)
            clients.remove(callId)?.let(releaseClient)
        }
    }

    fun stopClientIfCurrent(callId: String, client: T) {
        synchronized(lock) {
            if (clients[callId] === client) stopClient(callId)
        }
    }

    fun stopAllClients() {
        synchronized(lock) {
            subscribedCallIds.clear()
            val released = clients.values.toList()
            clients.clear()
            released.forEach(releaseClient)
        }
    }

    fun clientCount(): Int = synchronized(lock) { clients.size }

    fun clientIds(): Set<String> = synchronized(lock) { clients.keys.toSet() }
}
