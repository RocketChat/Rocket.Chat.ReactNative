---- MODULE ResendQueue ----
\* The queue that sends two waiting messages again after a reconnection.
EXTENDS Integers, Sequences, FiniteSets

\* Each switch is one decision of the covered code. The other value is what an earlier version did.
KeysRestartTheRun == FALSE            \* app/sagas/resendMessages.ts:61 takeLeading (TRUE: takeLatest)
WaitEndsAfterGrace == FALSE           \* app/sagas/resendMessages.ts:40 waitForSendsInFlight has no time limit of its own
LoginCheckedBeforePost == TRUE        \* app/lib/methods/messageDelivery.ts:115 isAutomatic && !isLoginReady()
RateLimitKeepsPlace == TRUE           \* app/lib/methods/messageDelivery.ts:248 rate-limited returns wasWaiting
SilentStepsGivenUp == TRUE            \* app/lib/methods/messageDelivery.ts:46 settleInTime
LoginReadBeforeEncryption == TRUE     \* app/lib/methods/resendStoredMessage.ts:57 wasLoginReady

Msgs == {1, 2}

VARIABLES
  online,       \* isLoginReady()
  locked,       \* messages of an encrypted Room whose keys are missing
  keys,         \* ENCRYPTION.SET with enabled happened
  run,          \* off / waiting / passing / sending / paused
  left,         \* message ids the run still has to go through
  awaited,      \* sends that were in flight when the run began to wait
  keysWaiting,  \* a keys event is buffered in the actionChannel
  status,       \* none / temp / error / sent
  flag,         \* resend_on_reconnect
  send,         \* the send in flight per message
  posted,       \* order in which the server stored the messages
  owed,         \* the message failed for lack of connection and did not use its automatic attempt
  overtaken,    \* who sent the older messages that were in flight when the queue posted a newer one
  drops, taps, limits
vars == <<online, locked, keys, run, left, awaited, keysWaiting, status, flag, send, posted, owed, overtaken, drops, taps, limits>>

NoSend == [kind |-> "none", step |-> "none", wasReady |-> FALSE, wasWaiting |-> FALSE, postedOnline |-> FALSE, age |-> 0]
Busy(m) == send[m].kind # "none"
BusyNow == {m \in Msgs : Busy(m)}
Stored(m) == \E i \in DOMAIN posted : posted[i] = m
Waiting == SelectSeq(<<1, 2>>, LAMBDA m : flag[m])
Automatic(m) == send[m].kind = "auto"
Own(m) == run = "sending" /\ Automatic(m) /\ left # <<>> /\ Head(left) = m

Init ==
  /\ online \in BOOLEAN
  /\ locked \in {{}, {1}}
  /\ keys = FALSE
  /\ run = "off"
  /\ left = <<>>
  /\ awaited = {}
  /\ keysWaiting = FALSE
  /\ status = [m \in Msgs |-> "none"]
  /\ flag = [m \in Msgs |-> FALSE]
  /\ send = [m \in Msgs |-> NoSend]
  /\ posted = <<>>
  /\ owed = [m \in Msgs |-> FALSE]
  /\ overtaken = {}
  /\ drops = 0
  /\ taps = 0
  /\ limits = 0

CanEncrypt(m) == m \notin locked \/ keys

\* What the run does once its own send ends: go on, pause, or stop.
RunAfter(m, outcome) ==
  IF ~Own(m) THEN UNCHANGED <<run, left, awaited, keysWaiting>>
  ELSE IF outcome = "unanswered"                                  \* app/sagas/resendMessages.ts:28 return false
    THEN run' = "off" /\ left' = <<>> /\ awaited' = {} /\ keysWaiting' = FALSE
  ELSE IF outcome = "limited"                                     \* app/sagas/resendMessages.ts:23
    THEN run' = "paused" /\ UNCHANGED <<left, awaited, keysWaiting>>
  ELSE run' = "passing" /\ left' = Tail(left) /\ UNCHANGED <<awaited, keysWaiting>>

\* saveDelivery: one database write. app/lib/methods/messageDelivery.ts:194 and :255
Save(m, newStatus, newFlag, newOwed, outcome) ==
  /\ status' = [status EXCEPT ![m] = newStatus]
  /\ flag' = [flag EXCEPT ![m] = newFlag]
  /\ owed' = [owed EXCEPT ![m] = newOwed]
  /\ send' = [send EXCEPT ![m] = NoSend]
  /\ RunAfter(m, outcome)

StartRun ==
  /\ run' = "waiting"
  /\ left' = <<>>
  /\ awaited' = BusyNow
  /\ keysWaiting' = FALSE

\* sendMessage stores the message and tracks the send in the same turn. app/lib/methods/sendMessage.ts:45
TypeMessage(m) ==
  /\ status[m] = "none"
  /\ m = 2 => status[1] # "none"
  /\ IF CanEncrypt(m)
     THEN /\ status' = [status EXCEPT ![m] = "temp"]
          /\ flag' = [flag EXCEPT ![m] = TRUE]                    \* app/lib/methods/sendMessage.ts:83
          /\ send' = [send EXCEPT ![m] = [NoSend EXCEPT !.kind = "user", !.step = "requested", !.wasReady = online]]
          /\ UNCHANGED owed
     ELSE /\ status' = [status EXCEPT ![m] = "error"]
          /\ flag' = [flag EXCEPT ![m] = ~online]                 \* app/lib/methods/sendMessage.ts:83 !wasLoginReady
          /\ owed' = [owed EXCEPT ![m] = ~online]
          /\ UNCHANGED send
  /\ UNCHANGED <<online, locked, keys, run, left, awaited, keysWaiting, posted, overtaken, drops, taps, limits>>

TapResend(m) ==
  /\ taps < 1
  /\ status[m] = "error"
  /\ ~Busy(m)                                                     \* app/lib/methods/resendStoredMessage.ts:71 isSendInFlight
  /\ send' = [send EXCEPT ![m] = [NoSend EXCEPT !.kind = "user", !.step = "encrypting", !.wasReady = online, !.wasWaiting = flag[m]]]
  /\ owed' = [owed EXCEPT ![m] = @ \/ ~online]
  /\ taps' = taps + 1
  /\ UNCHANGED <<online, locked, keys, run, left, awaited, keysWaiting, status, flag, posted, overtaken, drops, limits>>

\* Encryption.encryptMessage answers, or its limit passes, and the message is marked as sending or saved as held.
EncryptionEnds(m, encrypted) ==
  /\ send[m].step = "encrypting"
  /\ encrypted => CanEncrypt(m)
  /\ ~encrypted => (~CanEncrypt(m) \/ send[m].age = 1)
  /\ IF encrypted
     THEN /\ status' = [status EXCEPT ![m] = "temp"]              \* app/lib/methods/resendStoredMessage.ts:63 markAsSending
          /\ flag' = [flag EXCEPT ![m] = TRUE]
          /\ send' = [send EXCEPT ![m].step = "marked", ![m].age = 0]
          /\ UNCHANGED <<run, left, awaited, keysWaiting, owed>>
     ELSE LET wasReady == IF LoginReadBeforeEncryption THEN send[m].wasReady ELSE online
          IN Save(m, "error", send[m].wasWaiting \/ ~wasReady, owed[m], "held")   \* app/lib/methods/resendStoredMessage.ts:60
  /\ UNCHANGED <<online, locked, keys, posted, overtaken, drops, taps, limits>>

\* deliverMessage checks the session and posts in the same turn. app/lib/methods/messageDelivery.ts:115 and :124
Deliver(m) ==
  /\ send[m].step = "marked"
  /\ IF LoginCheckedBeforePost /\ Automatic(m) /\ ~online
     THEN Save(m, "error", TRUE, owed[m], "not-attempted") /\ UNCHANGED overtaken
     ELSE /\ send' = [send EXCEPT ![m].step = "requested", ![m].postedOnline = online]
          /\ overtaken' = overtaken \union {send[n].kind : n \in {o \in awaited : Own(m) /\ o < m /\ Busy(o)}}
          /\ UNCHANGED <<run, left, awaited, keysWaiting, status, flag, owed>>
  /\ UNCHANGED <<online, locked, keys, posted, drops, taps, limits>>

ServerStores(m) ==
  /\ send[m].step = "requested"
  /\ online
  /\ ~Stored(m)
  /\ posted' = Append(posted, m)
  /\ send' = [send EXCEPT ![m].step = "stored"]
  /\ UNCHANGED <<online, locked, keys, run, left, awaited, keysWaiting, status, flag, owed, overtaken, drops, taps, limits>>

\* The server answers 400 to an id it already has, and chat.getMessage finds it. app/lib/methods/messageDelivery.ts:101
AnswerArrives(m) ==
  /\ online
  /\ \/ send[m].step = "stored"
     \/ send[m].step = "requested" /\ Stored(m)
  /\ Save(m, "sent", FALSE, FALSE, "sent")
  /\ UNCHANGED <<online, locked, keys, posted, overtaken, drops, taps, limits>>

ServerRefuses(m) ==
  /\ send[m].step = "requested"
  /\ online
  /\ ~Stored(m)
  /\ Save(m, "error", FALSE, FALSE, "refused")
  /\ UNCHANGED <<online, locked, keys, posted, overtaken, drops, taps, limits>>

ServerRateLimits(m) ==
  /\ send[m].step = "requested"
  /\ online
  /\ limits < 2
  /\ limits' = limits + 1
  /\ Save(m, "error", IF RateLimitKeepsPlace THEN send[m].wasWaiting ELSE Automatic(m), owed[m] /\ send[m].wasWaiting, "limited")
  /\ UNCHANGED <<online, locked, keys, posted, overtaken, drops, taps>>

\* The connection drops the request, or its limit passes. A request can outlive a reconnection.
RequestUnanswered(m) ==
  /\ send[m].step \in {"requested", "stored"}
  /\ ~online \/ drops > 0 \/ send[m].age = 1
  /\ Save(m, "error", ~Automatic(m), IF Automatic(m) /\ send[m].postedOnline THEN FALSE ELSE TRUE, "unanswered")
  /\ UNCHANGED <<online, locked, keys, posted, overtaken, drops, taps, limits>>

\* 60 seconds pass. A timer that is due fires before more time passes.
LimitPasses ==
  /\ \E m \in Msgs : Busy(m) /\ send[m].age < 2
  /\ SilentStepsGivenUp => \A m \in Msgs : send[m].age = 0
  /\ send' = [m \in Msgs |-> IF Busy(m) /\ send[m].step # "marked" /\ send[m].age < 2 THEN [send[m] EXCEPT !.age = @ + 1] ELSE send[m]]
  /\ send' # send
  /\ UNCHANGED <<online, locked, keys, run, left, awaited, keysWaiting, status, flag, posted, owed, overtaken, drops, taps, limits>>

LoseConnection ==
  /\ online
  /\ drops < 2
  /\ drops' = drops + 1
  /\ online' = FALSE
  /\ run' = "off"                                                 \* app/sagas/resendMessages.ts:56 interrupted
  /\ left' = <<>>
  /\ awaited' = {}
  /\ keysWaiting' = FALSE
  /\ UNCHANGED <<locked, keys, status, flag, send, posted, owed, overtaken, taps, limits>>

LoginSuccess ==
  /\ ~online                                                      \* app/lib/services/connect.ts:108
  /\ online' = TRUE
  /\ StartRun
  /\ UNCHANGED <<locked, keys, status, flag, send, posted, owed, overtaken, drops, taps, limits>>

KeysReady ==
  /\ ~keys
  /\ keys' = TRUE
  /\ IF ~online                                                   \* app/sagas/resendMessages.ts:51 !isLoginReady()
     THEN UNCHANGED <<run, left, awaited, keysWaiting>>
     ELSE IF run = "off" \/ KeysRestartTheRun
     THEN StartRun
     ELSE keysWaiting' = TRUE /\ UNCHANGED <<run, left, awaited>> \* app/sagas/resendMessages.ts:36 actionChannel
  /\ UNCHANGED <<online, locked, status, flag, send, posted, owed, overtaken, drops, taps, limits>>

WaitEnds ==
  /\ run = "waiting"
  /\ WaitEndsAfterGrace \/ \A m \in awaited : ~Busy(m)
  /\ run' = "passing"
  /\ left' = Waiting                                              \* app/lib/methods/resendStoredMessage.ts:27
  /\ awaited' = {m \in awaited : Busy(m)}
  /\ UNCHANGED <<online, locked, keys, keysWaiting, status, flag, send, posted, owed, overtaken, drops, taps, limits>>

StartsAutomaticSend(m) ==
  send' = [send EXCEPT ![m] = [NoSend EXCEPT !.kind = "auto", !.step = "encrypting", !.wasReady = online, !.wasWaiting = TRUE]]

NextMessage ==
  /\ \/ run = "passing" /\ left # <<>>
     \/ run = "paused"                                            \* app/sagas/resendMessages.ts:24 the delay ends
  /\ LET m == Head(left)
     IN IF Busy(m) \/ ~flag[m]                                    \* app/lib/methods/resendStoredMessage.ts:71 and :46
        THEN run' = "passing" /\ left' = Tail(left) /\ UNCHANGED send
        ELSE run' = "sending" /\ StartsAutomaticSend(m) /\ UNCHANGED left
  /\ UNCHANGED <<online, locked, keys, awaited, keysWaiting, status, flag, posted, owed, overtaken, drops, taps, limits>>

PassEnds ==
  /\ run = "passing"
  /\ left = <<>>
  /\ IF keysWaiting                                               \* app/sagas/resendMessages.ts:42 flush
     THEN StartRun
     ELSE run' = "off" /\ awaited' = {} /\ UNCHANGED <<left, keysWaiting>>
  /\ UNCHANGED <<online, locked, keys, status, flag, send, posted, owed, overtaken, drops, taps, limits>>

Done ==
  /\ run = "off"
  /\ BusyNow = {}
  /\ UNCHANGED vars

Next ==
  \/ \E m \in Msgs : TypeMessage(m)
  \/ \E m \in Msgs : TapResend(m)
  \/ \E m \in Msgs, encrypted \in BOOLEAN : EncryptionEnds(m, encrypted)
  \/ \E m \in Msgs : Deliver(m)
  \/ \E m \in Msgs : ServerStores(m)
  \/ \E m \in Msgs : AnswerArrives(m)
  \/ \E m \in Msgs : ServerRefuses(m)
  \/ \E m \in Msgs : ServerRateLimits(m)
  \/ \E m \in Msgs : RequestUnanswered(m)
  \/ LimitPasses
  \/ LoseConnection
  \/ LoginSuccess
  \/ KeysReady
  \/ WaitEnds
  \/ NextMessage
  \/ PassEnds
  \/ Done

Spec == Init /\ [][Next]_vars

\* The queue never posts a message while an older one the user sent before the queue started is still unanswered.
OlderSendEndsFirst == "user" \notin overtaken

\* The queue never posts a message while an older one it sent itself is still unanswered.
QueueSendsOneAtATime == "auto" \notin overtaken

\* A message that failed for lack of connection, or whose Resend was tapped offline, stays in the queue until the server answers it or its automatic attempt is used over a live connection. A rate limit is no answer for a message that was already waiting.
WaitingMessageKeepsItsPlace == \A m \in Msgs : (owed[m] /\ ~Busy(m)) => flag[m]

\* No send stays silent past the limit, so none holds back the other messages for good.
SilentSendIsGivenUp == \A m \in Msgs : send[m].age <= 1
====
