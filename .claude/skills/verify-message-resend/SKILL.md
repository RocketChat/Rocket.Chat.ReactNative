---
name: verify-message-resend
description: Checks what happens to text messages that failed for lack of connection and are sent again after a reconnection. Model-checks the resend queue (order, one send at a time, rate limits, silent requests, keys ready during a run) and the two local copies of a thread reply (logout, next user, deletion during a send, late answers, missing encryption keys) over every order of events, then drives the real saga, sendMessage, Resend and Delete through each known bug and checks that recorded runs follow the models. Use when changing app/sagas/resendMessages.ts, messageDelivery.ts, resendStoredMessage.ts, sendMessage.ts or MessageErrorActions.tsx, or when messages go out twice, out of order, as plain text, under another user, never, or keep an error the server does not have.
metadata:
  covers:
    - app/sagas/resendMessages.ts
    - app/lib/methods/messageDelivery.ts
    - app/lib/methods/resendStoredMessage.ts
    - app/lib/methods/sendMessage.ts
    - app/containers/MessageErrorActions.tsx
  check: $SKILL_DIR/check.sh
---

# Verify the message resend

The resend queue is the saga in `app/sagas/resendMessages.ts`. After `LOGIN.SUCCESS`, or `ENCRYPTION.SET` with the keys ready, it goes through the messages with `resend_on_reconnect` and sends each one again. A reply in a Thread has two local copies: the **Room copy** (`messages`) and the **Thread copy** (`thread_messages`).

`check.sh` runs three things:

- **Two TLA+ models**, checked by everystate (a model checker that needs no Java) over every order of their events. `model/ResendQueue.tla` has two messages and the queue. `model/ReplyCopies.tla` has one thread reply with both copies, a logout and the next user.
- **Replays.** `harness/messageResend.verify.ts` drives the real saga, `sendMessage`, `resendMessage`, the Delete option and a real WatermelonDB (LokiJS) through each known bug.
- **Conformance.** The same file records nine runs of the real code, and `everystate conform` checks that each one is a behavior of its model.

## Rules

| Rule                          | Plain sentence                                                                                                                                                                                                                                                  | Harm when broken                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `OlderSendEndsFirst`          | The queue never posts a message while an older one the user sent before the queue started is still unanswered.                                                                                                                                                  | Messages reach the Room out of order.                           |
| `QueueSendsOneAtATime`        | The queue never posts a message while an older one it sent itself is still unanswered.                                                                                                                                                                          | Messages reach the Room out of order.                           |
| `WaitingMessageKeepsItsPlace` | A message that failed for lack of connection, or whose Resend was tapped offline, stays in the queue until the server answers it or its one automatic attempt is used over a live connection. A rate limit is no answer for a message that was already waiting. | The message keeps its error and never goes out on its own.      |
| `SilentSendIsGivenUp`         | No send stays silent past the 60 second limit.                                                                                                                                                                                                                  | One silent request blocks every other message.                  |
| `HeldMessageNeverPlain`       | The queue never sends as plain text a message held because the keys were missing.                                                                                                                                                                               | A message typed in an encrypted Room is readable by the server. |
| `QueuePostsOnlyAsAuthor`      | The queue posts a message only while its author is signed in.                                                                                                                                                                                                   | A message goes out after logout, or under another user.         |
| `SendPostsOnlyAsAuthor`       | A message the user sends is posted only while its author is signed in, however long its encryption takes.                                                                                                                                                       | A message goes out under another user.                          |
| `DeletedMessageNotPosted`     | A message whose Room copy is removed before it is posted never reaches the server.                                                                                                                                                                              | Everyone sees a message the user deleted.                       |
| `NothingDeletedWhileSending`  | Delete never removes the local copy of a message whose request is under way.                                                                                                                                                                                    | The user believes a sent message is gone.                       |
| `SentAnswerIsKept`            | Once the server says a message was sent, even after the app gave up waiting, every local copy shows it as sent.                                                                                                                                                 | A sent message keeps an error, and Resend posts it again.       |
| `ThreadCopyFollowsRoomCopy`   | The end of a send never leaves the Thread copy unsent for good when the Room copy shows the message as sent.                                                                                                                                                    | The Thread shows an error for a message everyone received.      |

## Open finding

`ThreadCopyFollowsRoomCopy` breaks on the sync commit. `saveStatus` in `messageDelivery.ts` gives the Thread copy the status of the request, although the Room copy already shows sent, and clears `resendOnReconnect`, so no later run repairs it. Two ways to get there:

1. `split-request-fails`: a thread reply is posted and the server stores it, but the answer hangs; a missed-messages sync marks only the Room copy as sent; the request fails; the Thread copy becomes an error.
2. `split-during-encryption`: the queue takes the reply; the sync marks only the Room copy as sent during the encryption; `markAsSending` sets the Thread copy to sending and the send ends there.

The sync marks only the Room copy when the Thread copy has a newer `_updatedAt` than the server message (`updateMessages.ts`), as with a device clock that runs ahead.

`check.sh` passes only while this rule breaks in the model and exactly these two replays fail with the recorded values. When the bug is fixed the script prints `CHANGED`. Then:

1. Set `SentRoomCopySettlesThread == TRUE` in `model/ReplyCopies.tla`, or mirror the fix if it differs.
2. Add `ThreadCopyFollowsRoomCopy` to `model/ReplyCopies.cfg`.
3. In `check.sh`, set `OPEN_REPLAYS='{}'` and replace `run open_finding` with `run mutant ReplyCopies thread-copy-left-behind ThreadCopyFollowsRoomCopy SentRoomCopySettlesThread=FALSE`.
4. Update the `ANCHORS` line for the Thread copy in `check.sh`.

## Run

From the repo root:

```sh
.claude/skills/verify-message-resend/check.sh
```

or `verify-gate run verify-message-resend`, which runs the same script and records the pass. It needs `node_modules`, `python3` and GNU `timeout`. It stops at 60 seconds and exits non-zero, since an unfinished check certifies nothing. At the sync commit it took 5 seconds (7 with a cold Jest cache), with 530,502 distinct states in `ResendQueue` and 69,149 in `ReplyCopies`. It exits 0 only when every line is one of the first kind below.

- `PASS`, `CAUGHT`, `CONFORMS`, `HOLDS`, `OPEN`: as expected.
- `DRIFT`: a code line the models mirror is gone. Read the change, mirror it in the model when it changes behavior, then update `ANCHORS`.
- `FAIL … current code`: a rule breaks in the model.
- `FAIL real code`: a known bug is back. The log named below it holds the values.
- `MISSED`: a broken variant of the model no longer breaks its rule. `STALE`: its switch is gone.
- `FAIL conformance`: the real code took a step the model does not have.
- `CHANGED`: the open finding no longer fails as recorded.

`replay-reviewed.sh` runs each replay against the code as it was when its bug was found, and passes when every one fails there. It is not part of the gate. It needs those commits in the clone, and prints `MISSING` otherwise. It took 9 seconds.

## Broken variants and replays

Each switch at the top of a model is one decision of the code. A mutant sets it to what an earlier version did.

| Mutant                     | Rule                          | Replay                                          | Found at     |
| -------------------------- | ----------------------------- | ----------------------------------------------- | ------------ |
| `keys-restart-and-grace`   | `QueueSendsOneAtATime`        | `order-keys-restart`                            | `6677cf7918` |
| `grace`                    | `OlderSendEndsFirst`          | `order-long-send`                               | `6677cf7918` |
| `no-login-check`           | `WaitingMessageKeepsItsPlace` | `dead-connection`                               | `6677cf7918` |
| `rate-limit-drops`         | `WaitingMessageKeepsItsPlace` | `rate-limit-resend`                             | `6677cf7918` |
| `held-as-plain`            | `HeldMessageNeverPlain`       | `room-decrypted`, `room-removed`                | `6677cf7918` |
| `queue-posts-after-logout` | `QueuePostsOnlyAsAuthor`      | `logout-queue`                                  | `6677cf7918` |
| `no-limit`                 | `SilentSendIsGivenUp`         | `silent-send`                                   | `3859a53d1f` |
| `send-posts-as-next-user`  | `SendPostsOnlyAsAuthor`       | `logout-next-user`                              | `3859a53d1f` |
| `any-copy-is-enough`       | `DeletedMessageNotPosted`     | `deleted-room-copy`, `delete-during-encryption` | `3859a53d1f` |
| `queue-posts-as-next-user` | `QueuePostsOnlyAsAuthor`      | `logout-closed-connection`                      | `3f42a2a8be` |
| `late-answer-dropped`      | `SentAnswerIsKept`            | `late-answer`                                   | `3f42a2a8be` |
| `delete-ignores-send`      | `NothingDeletedWhileSending`  | `delete-during-request`                         | `3f42a2a8be` |
| `login-read-late`          | `WaitingMessageKeepsItsPlace` | `resend-offline`                                | `3f42a2a8be` |

## Read a result

Read every model result with `/statechart`, on a copy of the `.tla`, its `.cfg` and its `.view.ts`. It shows a broken rule as its shortest path. Then replay that path with the real code: add an `it` under `replays` in `harness/messageResend.verify.ts`, one `world` call per step.

- The path replays: the bug is in the code. Fix the code and rerun.
- A step cannot happen in the code: the model is wrong. Fix the model and cite the line that rules the step out.
- Never weaken a rule to make it pass.

`world.tsx` answers each request by hand: `serverAccepts`, `requestFails`, `serverRateLimits`, `requestStaysSilent`. `holdEncryption` and `finishEncryption` stop a send in the middle.

## Change the code on purpose

1. Mirror the change in the action named after the step, and update its `file:line`.
2. Update the switch and mutant that guarded the old behavior, and `ANCHORS`.
3. For a new step, record a run that takes it.

## Scope and assumptions

- `ResendQueue`: two messages, two lost connections, one Resend tap, two rate limits, one keys event, one message of an encrypted Room without its key.
- `ReplyCopies`: one reply, two lost connections, one Resend tap, one logout, one next user.
- One automatic attempt per failed send, a message typed during a run going out before older waiting ones, and giving up a request after 60 seconds without aborting it are product decisions. No rule forbids them.
- One `db.write` is one step. In `ResendQueue` the end of the encryption and the write after it are one step: no other send can touch the message while its send is tracked. That model reads the server's 400 and `chat.getMessage` as one answer; `ReplyCopies` splits them.
- Between the write of `markAsSending` and the post there is no wait, so another write removing the Room copy exactly there is left out.
- A late answer to `chat.getMessage` is not saved by the code. The message stays in the queue, so no rule covers it.
- A Resend tap sends what the Room allows at that moment, also as plain text. `HeldMessageNeverPlain` covers the queue only.
- `QueuePostsOnlyAsAuthor` and `SendPostsOnlyAsAuthor` leave out a Resend that the next user taps on a message of the previous one.
- The replays mock the REST calls, `Encryption.encryptMessage` and the action sheet. WatermelonDB, the reducers, the saga and the covered files are real.
- Covered by `app/sagas/__tests__/resendMessages.test.ts` instead: a Thread that loads while a delivery is saved, and a switch to another Workspace between the server's 400 and `chat.getMessage`.
- Not covered: file uploads, other writers that prepare a row outside `db.write`, message order on the server when two devices send, and the 300 ms pace.

## Coverage record

| Code (look up by name)                                                                                                           | Model                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `resendMessages.ts`: `root`, `handleReconnection`, `resendInOrder`, `resendWaitingMessages`                                      | `ResendQueue`: `LoginSuccess`, `KeysReady`, `WaitEnds`, `NextMessage`, `PassEnds`, `RunAfter`                                                 |
| `messageDelivery.ts`: `trackSend`, `waitForSendsInFlight`, `settleInTime`, `deliverMessage`, `requestDelivery`, `confirmRefusal` | `Deliver`, `AnswerArrives`, `ServerRefuses`, `RequestUnanswered`, `LimitPasses`, `RequestGivenUp`, `LateAnswerArrives`, `ConfirmationArrives` |
| `messageDelivery.ts`: `saveStatus`, `applySendResult`, `saveDelivery`, `shouldResendOnReconnect`                                 | `Save`, `UnsentStatus`, `EndUnsent`, `SentStatus`                                                                                             |
| `resendStoredMessage.ts`: `getMessageIdsToResend`, `resend`, `wouldExposeEncryptedMessage`, `resendStoredMessage`                | `NextMessage`, `QueueStartsSend`, `TapResend`, `EncryptionEnds`                                                                               |
| `sendMessage.ts`: `sendMessage`, `storeAndDeliverMessage`                                                                        | `TypeMessage`, `TypeReply`, `ReplyStored`                                                                                                     |
| `MessageErrorActions.tsx`: `handleDelete`                                                                                        | `TapDelete`                                                                                                                                   |

Sync commit: `de052fa418`. Move it forward only after you confirm, by reading the covered code at the new commit, that the models still describe it and `check.sh` passes there.
