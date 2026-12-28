---- MODULE ReplyCopies ----
\* One thread reply with its two local copies, from typing to delivery, across logout, deletion and late answers.
EXTENDS Integers, FiniteSets

\* Each switch is one decision of the covered code. The other value is what an earlier version did.
LoginCheckedBeforePost == TRUE     \* app/lib/methods/messageDelivery.ts:115 isAutomatic && !isLoginReady()
UserCheckedBeforePost == TRUE      \* app/lib/methods/messageDelivery.ts:115 !isSameUser(session)
AuthorCheckedByQueue == TRUE       \* app/lib/methods/resendStoredMessage.ts:46 stored.authorId === getCurrentUserId()
HeldReplyMarkedEncrypted == TRUE   \* app/lib/methods/sendMessage.ts:84 type is E2E_MESSAGE_TYPE when there is no message
ReadCopyMustRemain == TRUE         \* app/lib/methods/resendStoredMessage.ts:64 unsentIn.includes(stored.table)
DeleteWaitsForSend == TRUE         \* app/containers/MessageErrorActions.tsx:32 isSendInFlight(message.id)
LateSentAnswerSaved == TRUE        \* app/lib/methods/messageDelivery.ts:118 saveLateDelivery
SentRoomCopySettlesThread == FALSE \* app/lib/methods/messageDelivery.ts:227 the Thread copy takes the status of the request

VARIABLES
  session,      \* author / loggedOut / closed (sdk.host is null) / wiped (database reset) / next
  ready,        \* isLoginReady()
  encrypted,    \* the Room is encrypted now
  typedLocked,  \* the reply was typed in an encrypted Room without its key
  hasKey,       \* the user has the Room key
  markedE2E,    \* the stored copies have t = E2E_MESSAGE_TYPE
  room, thread, \* absent / temp / error / sent
  flag,         \* resend_on_reconnect of the Room copy
  send,         \* the send in flight
  onServer,     \* the server stored the reply
  late,         \* a request the app gave up on can still answer
  told,         \* the app received a sent answer to chat.sendMessage for the stored reply
  runs,         \* a run of the queue can pick the reply
  postedAs,     \* who was signed in at each post, and whether the user or the queue sent it
  exposed,      \* the queue posted a reply typed without the key as plain text
  deleted,      \* the user deleted the copy the current send read, or will read
  postedDeleted, deletedInFlight, split,
  drops, taps, typed
vars == <<session, ready, encrypted, typedLocked, hasKey, markedE2E, room, thread, flag, send, onServer, late, told, runs, postedAs, exposed, deleted, postedDeleted, deletedInFlight, split, drops, taps, typed>>

world == <<session, ready, encrypted, hasKey, drops>>
copies == <<room, thread, flag>>
ghosts == <<postedAs, exposed, postedDeleted, deletedInFlight>>
rest == <<typedLocked, typed, markedE2E>>

NoSend == [kind |-> "none", step |-> "none", table |-> "none", as |-> "none", ready |-> FALSE, waiting |-> FALSE, plain |-> FALSE, outcome |-> "none"]
Idle == send.kind = "none"
Tracked == ~Idle /\ send.step # "typing"    \* app/lib/methods/sendMessage.ts:45 trackSend starts after the encryption
HostOpen == session \in {"author", "loggedOut", "next"}

Init ==
  /\ session = "author"
  /\ ready \in BOOLEAN
  /\ encrypted \in BOOLEAN
  /\ hasKey \in BOOLEAN
  /\ typedLocked = FALSE
  /\ markedE2E = FALSE
  /\ room = "absent"
  /\ thread = "absent"
  /\ flag = FALSE
  /\ send = NoSend
  /\ onServer = FALSE
  /\ late = FALSE
  /\ told = FALSE
  /\ runs = FALSE
  /\ postedAs = {}
  /\ exposed = FALSE
  /\ deleted = FALSE
  /\ postedDeleted = FALSE
  /\ deletedInFlight = FALSE
  /\ split = FALSE
  /\ drops = 0
  /\ taps = 0
  /\ typed = FALSE

\* sendMessage reads the session and the login, then awaits the encryption. app/lib/methods/sendMessage.ts:35
TypeReply ==
  /\ ~typed
  /\ session = "author"
  /\ typed' = TRUE
  /\ send' = [NoSend EXCEPT !.kind = "user", !.step = "typing", !.table = "room", !.as = session, !.ready = ready]
  /\ UNCHANGED <<world, copies, ghosts, typedLocked, markedE2E, onServer, late, told, runs, deleted, split, taps>>

\* storeAndDeliverMessage writes both copies in one database write. app/lib/methods/sendMessage.ts:87
ReplyStored ==
  /\ send.step = "typing"
  /\ LET locked == encrypted /\ ~hasKey                 \* app/lib/encryption/encryption.ts:604
     IN /\ room' = (IF locked THEN "error" ELSE "temp")
        /\ thread' = (IF locked THEN "error" ELSE "temp")
        /\ flag' = (~locked \/ ~send.ready)              \* app/lib/methods/sendMessage.ts:83
        /\ markedE2E' = (encrypted /\ (hasKey \/ HeldReplyMarkedEncrypted))
        /\ typedLocked' = locked
        /\ send' = (IF locked THEN NoSend ELSE [send EXCEPT !.step = "marked", !.plain = ~encrypted])
  /\ UNCHANGED <<world, ghosts, onServer, late, told, runs, deleted, split, taps, typed>>

StartsSend(kind) ==
  send' = [NoSend EXCEPT !.kind = kind, !.step = "encrypting", !.table = IF room # "absent" THEN "room" ELSE "thread", !.as = session, !.ready = ready, !.waiting = flag]

\* The query only finds Room copies. app/lib/methods/resendStoredMessage.ts:27 and :46
QueueStartsSend ==
  /\ runs
  /\ ready
  /\ Idle
  /\ flag
  /\ room # "absent"
  /\ AuthorCheckedByQueue => session = "author"
  /\ runs' = FALSE
  /\ IF room = "sent"                                    \* app/lib/methods/resendStoredMessage.ts:53
     THEN thread' = (IF thread = "absent" THEN "absent" ELSE "sent") /\ flag' = FALSE /\ UNCHANGED send
     ELSE StartsSend("auto") /\ UNCHANGED <<thread, flag>>
  /\ deleted' = FALSE
  /\ UNCHANGED <<world, ghosts, rest, room, onServer, late, told, split, taps>>

TapResend ==
  /\ taps < 1
  /\ session = "author"
  /\ Idle                                                \* app/lib/methods/resendStoredMessage.ts:71
  /\ room = "error" \/ (room = "absent" /\ thread = "error")
  /\ taps' = taps + 1
  /\ StartsSend("user")
  /\ deleted' = FALSE
  /\ UNCHANGED <<world, copies, ghosts, rest, onServer, late, told, runs, split>>

\* A send ends while the Room copy shows sent: the Thread copy must not be left behind outside the queue.
LeavesThreadBehind(newThread, newFlag) == room = "sent" /\ newThread \in {"error", "temp"} /\ ~newFlag

\* saveStatus with an unsent status. app/lib/methods/messageDelivery.ts:194
UnsentStatus(s, keepWaiting) ==
  /\ room' = (IF room \in {"absent", "sent"} THEN room ELSE s)
  /\ thread' = (IF thread \in {"absent", "sent"} THEN thread
                ELSE IF SentRoomCopySettlesThread /\ room = "sent" THEN "sent" ELSE s)
  /\ flag' = (keepWaiting /\ room \notin {"absent", "sent"})

EndUnsent(keepWaiting) ==
  /\ UnsentStatus("error", keepWaiting)
  /\ split' = (split \/ LeavesThreadBehind(thread', flag'))
  /\ send' = NoSend

\* The encryption ends. A reply held for its key is saved, any other is marked as sending.
EncryptionEnds ==
  /\ send.step = "encrypting"
  /\ LET plain == ~encrypted
         none == encrypted /\ ~hasKey
         wouldExpose == send.kind = "auto" /\ plain /\ markedE2E    \* app/lib/methods/resendStoredMessage.ts:32
         waits == IF send.ready THEN send.waiting ELSE TRUE         \* app/lib/methods/resendStoredMessage.ts:60
         unsentIn == {t \in {"room", "thread"} : (IF t = "room" THEN room ELSE thread) \in {"temp", "error"}}
         goesOn == IF ReadCopyMustRemain THEN send.table \in unsentIn ELSE unsentIn # {}
     IN IF none \/ wouldExpose
        THEN EndUnsent(waits)
        ELSE /\ UnsentStatus("temp", TRUE)                          \* app/lib/methods/messageDelivery.ts:234 markAsSending
             /\ send' = (IF goesOn THEN [send EXCEPT !.step = "marked", !.plain = plain] ELSE NoSend)
             /\ split' = (split \/ (~goesOn /\ LeavesThreadBehind(thread', flag')))
  /\ UNCHANGED <<world, ghosts, rest, onServer, late, told, runs, deleted, taps>>

\* deliverMessage checks the session and posts in the same turn. app/lib/methods/messageDelivery.ts:115 and :124
Deliver ==
  /\ send.step = "marked"
  /\ IF ~HostOpen \/ (UserCheckedBeforePost /\ session # send.as) \/ (LoginCheckedBeforePost /\ send.kind = "auto" /\ ~ready)
     THEN EndUnsent(TRUE) /\ UNCHANGED <<postedAs, exposed, postedDeleted>>
     ELSE /\ send' = [send EXCEPT !.step = "requested"]
          /\ postedAs' = postedAs \union {<<send.kind, session>>}
          /\ exposed' = (exposed \/ (send.kind = "auto" /\ send.plain /\ typedLocked))
          /\ postedDeleted' = (postedDeleted \/ deleted)
          /\ UNCHANGED <<copies, split>>
  /\ UNCHANGED <<world, rest, deletedInFlight, onServer, late, told, runs, deleted, taps>>

ServerStores ==
  /\ send.step = "requested"
  /\ HostOpen
  /\ ~onServer
  /\ onServer' = TRUE
  /\ send' = [send EXCEPT !.step = "stored"]
  /\ UNCHANGED <<world, copies, ghosts, rest, late, told, runs, deleted, split, taps>>

SentStatus ==
  /\ room' = (IF room = "absent" THEN "absent" ELSE "sent")
  /\ thread' = (IF thread = "absent" THEN "absent" ELSE "sent")
  /\ flag' = FALSE

AnswerArrives ==
  /\ send.step = "stored"
  /\ HostOpen
  /\ SentStatus
  /\ told' = TRUE
  /\ send' = NoSend
  /\ UNCHANGED <<world, ghosts, rest, onServer, late, runs, deleted, split, taps>>

\* 400: the server refuses the reply or already has its id, so the app asks for it. app/lib/methods/messageDelivery.ts:125
ServerRefuses ==
  /\ send.step = "requested"
  /\ session = "author"
  /\ send' = [send EXCEPT !.step = "asking"]
  /\ UNCHANGED <<world, copies, ghosts, rest, onServer, late, told, runs, deleted, split, taps>>

ConfirmationArrives ==
  /\ send.step = "asking"
  /\ HostOpen
  /\ IF onServer THEN SentStatus /\ send' = NoSend /\ UNCHANGED split ELSE EndUnsent(FALSE)
  /\ UNCHANGED <<world, ghosts, rest, onServer, late, told, runs, deleted, taps>>

Unanswered == EndUnsent(IF send.step = "asking" THEN TRUE ELSE send.kind = "user")   \* app/lib/methods/messageDelivery.ts:243 and :245

RequestFails ==
  /\ send.step \in {"requested", "stored", "asking"}
  /\ Unanswered
  /\ UNCHANGED <<world, ghosts, rest, onServer, late, told, runs, deleted, taps>>

\* The limit passes without aborting the request. app/lib/methods/messageDelivery.ts:46
RequestGivenUp ==
  /\ send.step \in {"requested", "stored"}
  /\ Unanswered
  /\ late' = TRUE
  /\ UNCHANGED <<world, ghosts, rest, onServer, told, runs, deleted, taps>>

LateAnswerArrives ==
  /\ late
  /\ HostOpen
  /\ late' = FALSE
  /\ onServer' = TRUE
  /\ told' = TRUE
  /\ IF LateSentAnswerSaved THEN SentStatus ELSE UNCHANGED copies
  /\ UNCHANGED <<world, ghosts, rest, send, runs, deleted, split, taps>>

\* loadMissedMessages updates the Room copy always and the Thread copy only when its _updatedAt is older. app/lib/methods/updateMessages.ts:85 and :91
SyncMarksSent(threadToo) ==
  /\ onServer
  /\ session = "author"
  /\ ready
  /\ room \in {"temp", "error"}
  /\ room' = "sent"
  /\ thread' = (IF threadToo /\ thread # "absent" THEN "sent" ELSE thread)
  /\ UNCHANGED <<world, ghosts, rest, flag, send, onServer, late, told, runs, deleted, split, taps>>

\* The action sheet can be open since before the send began. app/containers/MessageErrorActions.tsx:31
TapDelete(fromThread) ==
  /\ session = "author"
  /\ ~deleted
  /\ room \in {"temp", "error"}
  /\ fromThread => thread # "absent"
  /\ DeleteWaitsForSend => ~Tracked
  /\ room' = "absent"
  /\ thread' = (IF fromThread THEN "absent" ELSE thread)
  /\ flag' = FALSE
  /\ deleted' = TRUE
  /\ deletedInFlight' = (deletedInFlight \/ send.step \in {"requested", "stored", "asking"})
  /\ UNCHANGED <<world, postedAs, exposed, postedDeleted, rest, send, onServer, late, told, runs, split, taps>>

\* Another write removes the Room copy while the reply is encrypted.
RoomCopyRemoved ==
  /\ send.step = "encrypting"
  /\ send.table = "room"
  /\ room # "absent"
  /\ room' = "absent"
  /\ flag' = FALSE
  /\ deleted' = TRUE
  /\ UNCHANGED <<world, ghosts, rest, thread, send, onServer, late, told, runs, split, taps>>

LoseConnection ==
  /\ ready
  /\ drops < 2
  /\ drops' = drops + 1
  /\ ready' = FALSE
  /\ runs' = FALSE
  /\ UNCHANGED <<session, encrypted, hasKey, copies, ghosts, rest, send, onServer, late, told, deleted, split, taps>>

Reconnect ==
  /\ session = "author"
  /\ ~ready
  /\ ready' = TRUE
  /\ runs' = TRUE
  /\ UNCHANGED <<session, encrypted, hasKey, drops, copies, ghosts, rest, send, onServer, late, told, deleted, split, taps>>

KeyArrives ==
  /\ encrypted
  /\ ~hasKey
  /\ session = "author"
  /\ hasKey' = TRUE
  /\ runs' = ready                                       \* app/sagas/resendMessages.ts:51 !isLoginReady()
  /\ UNCHANGED <<session, ready, encrypted, drops, copies, ghosts, rest, send, onServer, late, told, deleted, split, taps>>

\* The Room stops being encrypted, or is removed: either way encryptMessage returns plain text. app/lib/encryption/encryption.ts:598 and :608
RoomStopsBeingEncrypted ==
  /\ encrypted
  /\ encrypted' = FALSE
  /\ UNCHANGED <<session, ready, hasKey, drops, copies, ghosts, rest, send, onServer, late, told, runs, deleted, split, taps>>

LogOut ==
  /\ session = "author"
  /\ typed
  /\ session' = "loggedOut"
  /\ ready' = FALSE
  /\ runs' = FALSE
  /\ UNCHANGED <<encrypted, hasKey, drops, copies, ghosts, rest, send, onServer, late, told, deleted, split, taps>>

ConnectionCloses ==                                      \* app/lib/methods/logout.ts:149
  /\ session = "loggedOut"
  /\ session' = "closed"
  /\ UNCHANGED <<ready, encrypted, hasKey, drops, copies, ghosts, rest, send, onServer, late, told, runs, deleted, split, taps>>

DatabaseReset ==                                         \* app/lib/methods/logout.ts:154
  /\ session = "closed"
  /\ session' = "wiped"
  /\ room' = "absent"
  /\ thread' = "absent"
  /\ flag' = FALSE
  /\ told' = FALSE
  /\ UNCHANGED <<ready, encrypted, hasKey, drops, ghosts, rest, send, onServer, late, runs, deleted, split, taps>>

NextUserSignsIn ==
  /\ session = "wiped"
  /\ session' = "next"
  /\ ready' = TRUE
  /\ runs' = TRUE
  /\ UNCHANGED <<encrypted, hasKey, drops, copies, ghosts, rest, send, onServer, late, told, deleted, split, taps>>

Done == Idle /\ UNCHANGED vars

Next ==
  \/ TypeReply
  \/ ReplyStored
  \/ QueueStartsSend
  \/ TapResend
  \/ EncryptionEnds
  \/ Deliver
  \/ ServerStores
  \/ AnswerArrives
  \/ ServerRefuses
  \/ ConfirmationArrives
  \/ RequestFails
  \/ RequestGivenUp
  \/ LateAnswerArrives
  \/ \E threadToo \in BOOLEAN : SyncMarksSent(threadToo)
  \/ \E fromThread \in BOOLEAN : TapDelete(fromThread)
  \/ RoomCopyRemoved
  \/ LoseConnection
  \/ Reconnect
  \/ KeyArrives
  \/ RoomStopsBeingEncrypted
  \/ LogOut
  \/ ConnectionCloses
  \/ DatabaseReset
  \/ NextUserSignsIn
  \/ Done

Spec == Init /\ [][Next]_vars

\* The queue posts a message only while its author is signed in.
QueuePostsOnlyAsAuthor == \A post \in postedAs : post[1] = "auto" => post[2] = "author"

\* A message the user sends is posted only while its author is signed in, however long its encryption takes.
SendPostsOnlyAsAuthor == \A post \in postedAs : post[1] = "user" => post[2] = "author"

\* The queue never sends as plain text a message that was held because the keys were missing.
HeldMessageNeverPlain == ~exposed

\* A message deleted before it is posted never reaches the server.
DeletedMessageNotPosted == ~postedDeleted

\* Delete never removes the local copy of a message whose request is under way.
NothingDeletedWhileSending == ~deletedInFlight

\* Once the server has said the message was sent, even after the app gave up waiting, every local copy shows it as sent.
SentAnswerIsKept == (told /\ Idle) => (room \in {"absent", "sent"} /\ thread \in {"absent", "sent"})

\* The end of a send never leaves the Thread copy unsent for good when the Room copy shows the message as sent.
ThreadCopyFollowsRoomCopy == ~split
====
