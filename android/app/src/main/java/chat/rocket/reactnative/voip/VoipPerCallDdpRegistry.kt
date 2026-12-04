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
    private val loggedInCallIds = mutableSetOf<String>()
    private val subscribedCallIds = mutableSetOf<String>()

    fun clientFor(callId: String): T? = synchronized(lock) { clients[callId] }

    fun isLoggedIn(callId: String): Boolean = synchronized(lock) { loggedInCallIds.contains(callId) }

    fun isSubscribed(callId: String): Boolean = synchronized(lock) { subscribedCallIds.contains(callId) }

    fun putClient(callId: String, client: T) {
        synchronized(lock) {
            clients.remove(callId)?.let(releaseClient)
            clients[callId] = client
            loggedInCallIds.remove(callId)
            subscribedCallIds.remove(callId)
        }
    }

    fun markLoggedIn(callId: String) {
        synchronized(lock) {
            loggedInCallIds.add(callId)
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
            loggedInCallIds.remove(callId)
            subscribedCallIds.remove(callId)
            clients.remove(callId)?.let(releaseClient)
        }
    }

    fun stopClientIfCurrent(callId: String, client: T) {
        synchronized(lock) {
            if (clients[callId] !== client) return
            loggedInCallIds.remove(callId)
            subscribedCallIds.remove(callId)
            clients.remove(callId)?.let(releaseClient)
        }
    }

    fun stopAllClients() {
        synchronized(lock) {
            loggedInCallIds.clear()
            subscribedCallIds.clear()
            clients.values.forEach(releaseClient)
            clients.clear()
        }
    }

    fun clientCount(): Int = synchronized(lock) { clients.size }

    fun clientIds(): Set<String> = synchronized(lock) { clients.keys.toSet() }
}
