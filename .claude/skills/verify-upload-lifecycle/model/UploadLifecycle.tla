---- MODULE UploadLifecycle ----
EXTENDS Integers, FiniteSets

CONSTANTS Mutant, MaxCancels

Attempts == {"A", "B"}
FileIdOf(a) == IF a = "A" THEN "f1" ELSE "f2"
FileIds == {"none", "f1", "f2"}

VARIABLES queue,
          rowGen, rowLive, rowError, rowFileId,
          posted, arrived,
          pc, ref, fid, fbw, awaited, owns,
          cancelPc, cancelRef, cancels, tapCancelled, removedUnclaimed,
          sPc, sRef, sFid,
          lastAction, retryOnShown, bIsRetry, droppedFailure, lostFailure,
          workspaceReopened

rowVars == <<rowGen, rowLive, rowError, rowFileId, droppedFailure>>
serverVars == <<posted, arrived>>
attemptVars == <<pc, ref, fid, fbw, awaited, owns>>
cancelVars == <<cancelPc, cancelRef, cancels, tapCancelled, removedUnclaimed>>
settleVars == <<sPc, sRef, sFid>>
userVars == <<lastAction, retryOnShown, bIsRetry, lostFailure, workspaceReopened>>
intentVars == <<lastAction, retryOnShown, bIsRetry, workspaceReopened>>
vars == <<queue, rowVars, serverVars, attemptVars, cancelVars, settleVars, userVars>>

\* app/lib/methods/sendFileMessage/utils.ts:39 isAttemptCancelled
Cancelled(a) == queue # a

\* app/lib/methods/sendFileMessage/utils.ts:86 a write through a record object skips it once that object was destroyed
Live(g) == rowLive /\ rowGen = g

\* app/lib/methods/sendFileMessage/utils.ts:41-45 endUploadAttempt
End(a) ==
  queue' = IF queue = a \/ Mutant = "endAnyAttempt" THEN "none" ELSE queue

SetPc(a, p) == pc' = [pc EXCEPT ![a] = p]

Finish(a) == End(a) /\ SetPc(a, "done")

DestroyRow(g) ==
  IF Live(g)
  THEN /\ rowLive' = FALSE
       /\ droppedFailure' = (droppedFailure \/ (rowError /\ rowFileId \notin arrived))
       /\ rowError' = FALSE
       /\ rowFileId' = "none"
       /\ UNCHANGED rowGen
  ELSE UNCHANGED rowVars

DestroyRowByUser(g) ==
  IF Live(g)
  THEN /\ rowLive' = FALSE
       /\ rowError' = FALSE
       /\ rowFileId' = "none"
       /\ UNCHANGED <<rowGen, droppedFailure>>
  ELSE UNCHANGED rowVars

Init ==
  /\ queue = "A"
  /\ rowGen = 0
  /\ rowLive = FALSE
  /\ rowError = FALSE
  /\ rowFileId = "none"
  /\ posted = {}
  /\ arrived = {}
  /\ pc = [a \in Attempts |-> IF a = "A" THEN "readRemoval" ELSE "idle"]
  /\ ref = [a \in Attempts |-> 0]
  /\ fid = [a \in Attempts |-> "none"]
  /\ fbw = [a \in Attempts |-> "none"]
  /\ awaited = [a \in Attempts |-> 0]
  /\ owns = [a \in Attempts |-> FALSE]
  /\ cancelPc = "idle"
  /\ cancelRef = 0
  /\ cancels = 0
  /\ tapCancelled = {}
  /\ removedUnclaimed = FALSE
  /\ sPc = "idle"
  /\ sRef = 0
  /\ sFid = "none"
  /\ lastAction = "send"
  /\ retryOnShown = FALSE
  /\ bIsRetry = FALSE
  /\ droppedFailure = FALSE
  /\ lostFailure = FALSE
  /\ workspaceReopened = FALSE

StartSecondUpload(isRetry) ==
  /\ bIsRetry' = isRetry
  /\ IF queue # "none"                                 \* app/lib/methods/sendFileMessage/performUpload.ts:86
     THEN UNCHANGED queue /\ SetPc("B", "done")
     ELSE queue' = "B" /\ SetPc("B", "readRemoval")   \* app/lib/methods/sendFileMessage/performUpload.ts:92

TapRetry ==
  /\ pc["B"] = "idle"
  /\ rowLive /\ rowError                               \* app/containers/message/components/UploadStatus.tsx:133-134
  /\ lastAction' = "retry"
  /\ retryOnShown' = (rowFileId \in arrived)
  /\ StartSecondUpload(TRUE)
  /\ UNCHANGED <<rowVars, serverVars, ref, fid, fbw, awaited, owns, cancelVars, settleVars, lostFailure, workspaceReopened>>

SendSameFileAgain ==
  /\ pc["B"] = "idle"
  /\ lastAction' = "send"
  /\ StartSecondUpload(FALSE)
  /\ UNCHANGED <<rowVars, serverVars, ref, fid, fbw, awaited, owns, cancelVars, settleVars, retryOnShown, lostFailure, workspaceReopened>>

\* app/lib/methods/sendFileMessage/utils.ts:246 awaits the removal cancelUpload started for this upload path (utils.ts:57-58), if one is pending
ReadPendingRemoval(a) ==
  /\ pc[a] = "readRemoval"
  /\ IF cancelPc = "destroy" /\ Mutant # "noAwaitRemoval"
     THEN awaited' = [awaited EXCEPT ![a] = cancels] /\ SetPc(a, "awaitRemoval")
     ELSE UNCHANGED awaited /\ SetPc(a, "lookup")
  /\ UNCHANGED <<queue, rowVars, serverVars, ref, fid, fbw, owns, cancelVars, settleVars, userVars>>

RemovalLands(a) ==
  /\ pc[a] = "awaitRemoval"
  /\ (cancelPc = "idle" \/ cancels # awaited[a])
  /\ SetPc(a, "lookup")
  /\ UNCHANGED <<queue, rowVars, serverVars, ref, fid, fbw, awaited, owns, cancelVars, settleVars, userVars>>

LookUpRecord(a) ==
  /\ pc[a] = "lookup"
  /\ IF rowLive                                        \* app/lib/methods/sendFileMessage/utils.ts:249
     THEN /\ ref' = [ref EXCEPT ![a] = rowGen]
          /\ UNCHANGED queue
          /\ IF rowFileId # "none" /\ rowFileId \in arrived /\ Mutant # "retryIgnoresShownFile"   \* app/lib/methods/sendFileMessage/utils.ts:250-252
             THEN SetPc(a, "destroyExisting")
             ELSE SetPc(a, "reset")
     ELSE /\ UNCHANGED ref
          /\ IF a = "B" /\ bIsRetry /\ Mutant # "retryInsertsWithoutRecord"   \* app/lib/methods/sendFileMessage/utils.ts:224
             THEN Finish(a)
             ELSE UNCHANGED queue /\ SetPc(a, "insert")
  /\ UNCHANGED <<rowVars, serverVars, fid, fbw, awaited, owns, cancelVars, settleVars, userVars>>

\* app/lib/methods/sendFileMessage/utils.ts:217-224,257 the reset or insert and attempt.ownsRecord = true
Claim(a) ==
  /\ owns' = [owns EXCEPT ![a] = TRUE]
  /\ removedUnclaimed' = FALSE
  /\ UNCHANGED <<cancelPc, cancelRef, cancels, tapCancelled>>

InsertRow(a) ==
  /\ rowGen' = rowGen + 1
  /\ rowLive' = TRUE
  /\ rowError' = FALSE
  /\ rowFileId' = "none"
  /\ ref' = [ref EXCEPT ![a] = rowGen + 1]
  /\ UNCHANGED droppedFailure

ResetRecord(a) ==
  /\ pc[a] = "reset"
  /\ IF Live(ref[a])
     THEN /\ rowError' = FALSE
          /\ rowFileId' = "none"
          /\ UNCHANGED <<rowGen, rowLive, droppedFailure, queue, lostFailure>>
          /\ Claim(a)
          /\ SetPc(a, "prepare")
     ELSE /\ UNCHANGED <<rowVars, owns, cancelVars>>   \* WatermelonDB throws on update of a deleted record; performUpload.ts rethrows
          /\ lostFailure' = (lostFailure \/ ~Cancelled(a))
          /\ Finish(a)
  /\ UNCHANGED <<serverVars, ref, fid, fbw, awaited, settleVars, intentVars>>

DestroyExistingRecord(a) ==
  /\ pc[a] = "destroyExisting"
  /\ DestroyRow(ref[a])                                \* app/lib/methods/sendFileMessage/utils.ts:221-223
  /\ IF a = "B" /\ bIsRetry                            \* app/lib/methods/sendFileMessage/utils.ts:224
     THEN Finish(a)
     ELSE UNCHANGED queue /\ SetPc(a, "insert")
  /\ UNCHANGED <<serverVars, ref, fid, fbw, awaited, owns, cancelVars, settleVars, userVars>>

InsertRecord(a) ==
  /\ pc[a] = "insert"
  /\ IF rowLive
     THEN UNCHANGED <<rowVars, ref, owns, cancelVars>> /\ Finish(a)
     ELSE /\ InsertRow(a)
          /\ UNCHANGED queue
          /\ Claim(a)
          /\ SetPc(a, "prepare")
  /\ UNCHANGED <<serverVars, fid, fbw, awaited, settleVars, userVars>>

PrepareRequest(a) ==
  /\ pc[a] = "prepare"
  /\ IF Cancelled(a)                                   \* app/lib/methods/sendFileMessage/performUpload.ts:112
     THEN Finish(a)
     ELSE UNCHANGED queue /\ SetPc(a, "sending")
  /\ UNCHANGED <<rowVars, serverVars, ref, fid, fbw, awaited, owns, cancelVars, settleVars, userVars>>

UploadSucceeds(a) ==
  /\ pc[a] = "sending"
  /\ fid' = [fid EXCEPT ![a] = FileIdOf(a)]            \* app/lib/methods/sendFileMessage/performUpload.ts:122-123
  /\ SetPc(a, "afterSend")
  /\ UNCHANGED <<queue, rowVars, serverVars, ref, fbw, awaited, owns, cancelVars, settleVars, userVars>>

UploadFails(a) ==
  /\ pc[a] = "sending"
  /\ SetPc(a, "catch")
  /\ UNCHANGED <<queue, rowVars, serverVars, ref, fid, fbw, awaited, owns, cancelVars, settleVars, userVars>>

PlaceCachedCopy(a) ==
  /\ pc[a] = "afterSend"
  /\ IF Cancelled(a)                                   \* app/lib/methods/sendFileMessage/performUpload.ts:119,131
     THEN Finish(a)
     ELSE UNCHANGED queue /\ SetPc(a, "save")
  /\ UNCHANGED <<rowVars, serverVars, ref, fid, fbw, awaited, owns, cancelVars, settleVars, userVars>>

SaveUploadedFile(a) ==
  /\ pc[a] = "save"
  /\ NoClaimWriteBy(Attempts \ {a})
  /\ IF Live(ref[a])                                   \* app/lib/methods/sendFileMessage/utils.ts:156-165
     THEN rowFileId' = fid[a] /\ UNCHANGED <<rowGen, rowLive, rowError, droppedFailure>>
     ELSE UNCHANGED rowVars
  /\ IF Cancelled(a)                                   \* app/lib/methods/sendFileMessage/performUpload.ts:137
     THEN Finish(a)
     ELSE UNCHANGED queue /\ SetPc(a, "confirming")
  /\ UNCHANGED <<serverVars, ref, fid, fbw, awaited, owns, cancelVars, settleVars, userVars>>

ConfirmSucceeds(a) ==
  /\ pc[a] = "confirming"
  /\ posted' = posted \cup {fid[a]}                    \* app/lib/methods/sendFileMessage/sendFileMessageV2.ts:41-54
  /\ SetPc(a, "removeOnArrival")
  /\ UNCHANGED <<queue, rowVars, arrived, ref, fid, fbw, awaited, owns, cancelVars, settleVars, userVars>>

ConfirmFails(a) ==
  /\ pc[a] = "confirming"
  /\ SetPc(a, "catch")
  /\ UNCHANGED <<queue, rowVars, serverVars, ref, fid, fbw, awaited, owns, cancelVars, settleVars, userVars>>

ConfirmAnswerLost(a) ==
  /\ pc[a] = "confirming"
  /\ posted' = posted \cup {fid[a]}
  /\ SetPc(a, "catch")
  /\ UNCHANGED <<queue, rowVars, arrived, ref, fid, fbw, awaited, owns, cancelVars, settleVars, userVars>>

RemoveOnMessageArrival(a) ==
  /\ pc[a] = "removeOnArrival"
  /\ NoClaimWriteBy(Attempts \ {a})
  /\ IF ~Cancelled(a) \/ Mutant = "destroyWithoutCancelCheck"   \* app/lib/methods/sendFileMessage/performUpload.ts:62
     THEN DestroyRow(ref[a])
     ELSE UNCHANGED rowVars
  /\ Finish(a)                                         \* app/lib/methods/sendFileMessage/performUpload.ts:142-144
  /\ UNCHANGED <<serverVars, ref, fid, fbw, awaited, owns, cancelVars, settleVars, userVars>>

CatchUploadError(a) ==
  /\ pc[a] = "catch"
  /\ IF Cancelled(a) /\ Mutant # "noCancelCheckInCatch"   \* app/lib/methods/sendFileMessage/performUpload.ts:146
     THEN Finish(a) /\ UNCHANGED fbw
     ELSE /\ fbw' = [fbw EXCEPT ![a] = IF Live(ref[a]) THEN rowFileId ELSE "none"]   \* app/lib/methods/sendFileMessage/utils.ts:108
          /\ UNCHANGED queue
          /\ SetPc(a, "settleWait")
  /\ UNCHANGED <<rowVars, serverVars, ref, fid, awaited, owns, cancelVars, settleVars, userVars>>

SettleWaitEnds(a) ==
  /\ pc[a] = "settleWait"
  /\ IF fid[a] # "none" /\ fid[a] \in arrived          \* app/lib/methods/sendFileMessage/fileMessage.ts:41,44-50
     THEN SetPc(a, "settleSent")
     ELSE SetPc(a, "settleNotSent")
  /\ UNCHANGED <<queue, rowVars, serverVars, ref, fid, fbw, awaited, owns, cancelVars, settleVars, userVars>>

CanSettle(g, before, mayWrite) ==
  /\ Live(g)
  /\ (rowFileId = before \/ Mutant = "settleIgnoresFileIdChange")   \* app/lib/methods/sendFileMessage/utils.ts:111
  /\ (mayWrite \/ Mutant = "settleWithoutCanSettle")                 \* app/lib/methods/sendFileMessage/utils.ts:111

SettleRow(g, isSent) ==
  IF isSent
  THEN DestroyRow(g)                                   \* app/lib/methods/sendFileMessage/utils.ts:114-116
  ELSE rowError' = TRUE /\ UNCHANGED <<rowGen, rowLive, rowFileId, droppedFailure>>   \* app/lib/methods/sendFileMessage/utils.ts:118-122

SettleAttemptRecord(a) ==
  /\ pc[a] \in {"settleSent", "settleNotSent"}
  /\ NoClaimWriteBy(Attempts \ {a})
  /\ IF CanSettle(ref[a], fbw[a], ~Cancelled(a))
     THEN SettleRow(ref[a], pc[a] = "settleSent")
     ELSE UNCHANGED rowVars
  /\ Finish(a)                                         \* app/lib/methods/sendFileMessage/performUpload.ts:160-167
  /\ lostFailure' = (lostFailure \/ (/\ pc[a] = "settleNotSent"
                                      /\ ~Cancelled(a)
                                      /\ ~(Live(ref[a]) /\ (rowError \/ CanSettle(ref[a], fbw[a], TRUE)))))
  /\ UNCHANGED <<serverVars, ref, fid, fbw, awaited, owns, cancelVars, settleVars, intentVars>>

OwnedByRunningUpload == queue # "none" /\ owns[queue]

\* app/lib/methods/sendFileMessage/utils.ts:248-259 createUploadRecord looks the record up, checks whether its file is shown, and resets, deletes or inserts it in one write; no other write runs meanwhile
InClaimWrite(a) == pc[a] \in {"reset", "destroyExisting", "insert"} /\ Mutant # "claimOutsideWrite"

NoClaimWriteBy(others) == \A b \in others : ~InClaimWrite(b)

\* app/lib/methods/sendFileMessage/utils.ts:253-255 the claim write sees that switching workspace and back reopened the database, returns DATABASE_REOPENED without changing anything, and utils.ts:260-262 runs createUploadRecord again from utils.ts:246
ClaimSeesReopenedDatabase(a) ==
  /\ pc[a] \in {"reset", "destroyExisting", "insert"}
  /\ ~workspaceReopened
  /\ workspaceReopened' = TRUE
  /\ ref' = [ref EXCEPT ![a] = 0]
  /\ SetPc(a, IF Mutant = "reopenSkipsPendingRemoval" THEN "lookup" ELSE "readRemoval")
  /\ UNCHANGED <<queue, rowVars, serverVars, fid, fbw, awaited, owns, cancelVars, settleVars, lastAction, retryOnShown, bIsRetry, lostFailure>>

\* app/lib/methods/sendFileMessage/performUpload.ts:93? the send reads database.active when it starts, and getCurrentDatabase (utils.ts:65-71) swaps it only for a reopened copy of the same workspace database, so switching to another workspace changes nothing this model tracks. Mutant claimOnActiveDatabase reads database.active at the claim instead, while another workspace is active: the lookup finds no record there and the insert lands in that workspace, so no write of this attempt reaches the Room's record.
ClaimInOtherWorkspace(a) ==
  /\ Mutant = "claimOnActiveDatabase"
  /\ pc[a] = "lookup"
  /\ IF a = "B" /\ bIsRetry
     THEN UNCHANGED <<ref, owns>> /\ Finish(a)
     ELSE /\ ref' = [ref EXCEPT ![a] = -1]
          /\ owns' = [owns EXCEPT ![a] = TRUE]
          /\ UNCHANGED queue
          /\ SetPc(a, "prepare")
  /\ UNCHANGED <<rowVars, serverVars, fid, fbw, awaited, cancelVars, settleVars, userVars>>

TapCancel ==
  /\ cancelPc = "idle"
  /\ cancels < MaxCancels
  /\ rowLive                                           \* app/containers/message/components/UploadStatus.tsx:146
  /\ IF OwnedByRunningUpload \/ (queue # "none" /\ Mutant = "cancelAnyAttempt")   \* app/lib/methods/sendFileMessage/utils.ts:50-53
     THEN /\ queue' = IF Mutant = "cancelKeepsQueue" THEN queue ELSE "none"
          /\ tapCancelled' = tapCancelled \cup (IF owns[queue] THEN {queue} ELSE {})
     ELSE UNCHANGED <<queue, tapCancelled>>
  /\ cancelRef' = rowGen
  /\ cancelPc' = "destroy"
  /\ cancels' = cancels + 1
  /\ removedUnclaimed' = TRUE
  /\ lastAction' = "cancel"
  /\ UNCHANGED <<rowVars, serverVars, attemptVars, settleVars, retryOnShown, bIsRetry, lostFailure, workspaceReopened>>

CancelDestroysRecord ==
  /\ cancelPc = "destroy"
  /\ NoClaimWriteBy(Attempts)
  /\ IF ~OwnedByRunningUpload \/ Mutant = "removeClaimedRow"   \* app/lib/methods/sendFileMessage/utils.ts:57
     THEN DestroyRowByUser(cancelRef)
     ELSE UNCHANGED rowVars
  /\ cancelPc' = "idle"
  /\ UNCHANGED <<queue, serverVars, attemptVars, cancelRef, cancels, tapCancelled, removedUnclaimed, settleVars, userVars>>

OpenRoom ==
  /\ sPc = "idle"
  /\ sPc' = "fetch"
  /\ UNCHANGED <<queue, rowVars, serverVars, attemptVars, cancelVars, sRef, sFid, userVars>>

FetchInactiveUploads ==
  /\ sPc = "fetch"
  /\ IF rowLive /\ queue = "none"                      \* app/lib/methods/sendFileMessage/utils.ts:128
     THEN sRef' = rowGen /\ sFid' = rowFileId /\ sPc' = "wait"
     ELSE UNCHANGED <<sRef, sFid>> /\ sPc' = "done"
  /\ UNCHANGED <<queue, rowVars, serverVars, attemptVars, cancelVars, userVars>>

RoomSettleWaitEnds ==
  /\ sPc = "wait"
  /\ sPc' = IF sFid # "none" /\ sFid \in arrived THEN "sent" ELSE "notSent"
  /\ UNCHANGED <<queue, rowVars, serverVars, attemptVars, cancelVars, sRef, sFid, userVars>>

SettleInactiveRecord ==
  /\ sPc \in {"sent", "notSent"}
  /\ NoClaimWriteBy(Attempts)
  /\ IF CanSettle(sRef, sFid, queue = "none")          \* app/lib/methods/sendFileMessage/utils.ts:131
     THEN SettleRow(sRef, sPc = "sent")
     ELSE UNCHANGED rowVars
  /\ sPc' = "done"
  /\ UNCHANGED <<queue, serverVars, attemptVars, cancelVars, sRef, sFid, userVars>>

MessageArrives(f) ==
  /\ f \in posted \ arrived
  /\ arrived' = arrived \cup {f}
  /\ UNCHANGED <<queue, rowVars, posted, attemptVars, cancelVars, settleVars, userVars>>

Quiescent ==
  /\ pc["A"] = "done"
  /\ pc["B"] \in {"idle", "done"}
  /\ cancelPc = "idle"
  /\ sPc \in {"idle", "done"}

Done ==
  /\ Quiescent
  /\ UNCHANGED vars

AttemptStep(a) ==
  \/ ReadPendingRemoval(a)
  \/ RemovalLands(a)
  \/ LookUpRecord(a)
  \/ ClaimInOtherWorkspace(a)
  \/ ResetRecord(a)
  \/ DestroyExistingRecord(a)
  \/ InsertRecord(a)
  \/ PrepareRequest(a)
  \/ UploadSucceeds(a)
  \/ UploadFails(a)
  \/ PlaceCachedCopy(a)
  \/ SaveUploadedFile(a)
  \/ ConfirmSucceeds(a)
  \/ ConfirmFails(a)
  \/ ConfirmAnswerLost(a)
  \/ RemoveOnMessageArrival(a)
  \/ CatchUploadError(a)
  \/ SettleWaitEnds(a)
  \/ SettleAttemptRecord(a)

AppStep ==
  \/ CancelDestroysRecord
  \/ FetchInactiveUploads
  \/ RoomSettleWaitEnds
  \/ SettleInactiveRecord
  \/ \E a \in Attempts : AttemptStep(a)

Next ==
  \/ TapRetry
  \/ SendSameFileAgain
  \/ TapCancel
  \/ CancelDestroysRecord
  \/ OpenRoom
  \/ FetchInactiveUploads
  \/ RoomSettleWaitEnds
  \/ SettleInactiveRecord
  \/ \E f \in {"f1", "f2"} : MessageArrives(f)
  \/ \E a \in Attempts : ClaimSeesReopenedDatabase(a)
  \/ \E a \in Attempts : AttemptStep(a)
  \/ Done

Spec == Init /\ [][Next]_vars

LiveSpec == Spec /\ WF_vars(AppStep)

\* Once nothing is uploading, settling or cancelling, a Temp upload message on screen always shows Try again, never a progress bar that no upload drives.
NoStuckProgress == Quiescent => (rowLive => rowError)

\* After you tap Cancel or Remove, and nothing else is running, the Temp upload message is gone unless a send of the same file took it over afterwards.
RemovedStaysGone == (Quiescent /\ removedUnclaimed) => ~rowLive

\* A running upload stops only because you tapped Cancel on its own Temp upload message, never because you removed an older one of the same file.
OnlyOwnRowCancels == \A a \in Attempts : (pc[a] \notin {"idle", "done"} /\ queue # a) => a \in tapCancelled

\* When you tap Try again on a file whose message the Room already shows, the app does not post the file a second time.
RetryNeverRepostsShownFile == (Cardinality(posted) = 2) => ~retryOnShown

\* A send or retry that fails while you did not cancel it always leaves a Temp upload message with Try again.
FailedSendShowsTryAgain == ~lostFailure

\* The app never takes away a failed upload's Try again unless you removed it or the Room shows that upload's file.
FailedUploadKeptUntilShownOrRemoved == ~droppedFailure

\* A Temp upload message that shows Try again belongs to no running upload of that file.
FailedRowHasNoRunningUpload == (rowLive /\ rowError) => ~OwnedByRunningUpload

\* Every upload, Cancel and room settle the app starts eventually finishes, so no Temp upload message waits forever.
EventuallySettles == <>[]Quiescent
====
