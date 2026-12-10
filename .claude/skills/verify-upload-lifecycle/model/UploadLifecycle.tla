---- MODULE UploadLifecycle ----
EXTENDS Integers, FiniteSets

CONSTANTS Mutant, MaxCancels

Attempts == {"A", "B"}
FileIdOf(a) == IF a = "A" THEN "f1" ELSE "f2"
FileIds == {"none", "f1", "f2"}

VARIABLES queue,
          rowGen, rowLive, rowError, rowFileId,
          posted, arrived,
          pc, ref, fid, fbw,
          cancelPc, cancelRef, cancels,
          sPc, sRef, sFid,
          lastAction, retryOnShown, startedWhileRemoving, bIsRetry, droppedFailure, lostFailure

rowVars == <<rowGen, rowLive, rowError, rowFileId, droppedFailure>>
serverVars == <<posted, arrived>>
attemptVars == <<pc, ref, fid, fbw>>
cancelVars == <<cancelPc, cancelRef, cancels>>
settleVars == <<sPc, sRef, sFid>>
userVars == <<lastAction, retryOnShown, startedWhileRemoving, bIsRetry, lostFailure>>
intentVars == <<lastAction, retryOnShown, startedWhileRemoving, bIsRetry>>
vars == <<queue, rowVars, serverVars, attemptVars, cancelVars, settleVars, userVars>>

\* app/lib/methods/sendFileMessage/utils.ts:36 isAttemptCancelled
Cancelled(a) == queue # a

\* app/lib/methods/sendFileMessage/utils.ts:79 a write through a record object skips it once that object was destroyed
Live(g) == rowLive /\ rowGen = g

\* app/lib/methods/sendFileMessage/utils.ts:38-42 endUploadAttempt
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

AfterRecord(a) ==
  IF Cancelled(a) /\ Mutant # "noDiscardCancelled"     \* app/lib/methods/sendFileMessage/performUpload.ts:111
  THEN "discardCheck"
  ELSE "prepare"

Init ==
  /\ queue = "A"
  /\ rowGen = 0
  /\ rowLive = FALSE
  /\ rowError = FALSE
  /\ rowFileId = "none"
  /\ posted = {}
  /\ arrived = {}
  /\ pc = [a \in Attempts |-> IF a = "A" THEN "lookup" ELSE "idle"]
  /\ ref = [a \in Attempts |-> 0]
  /\ fid = [a \in Attempts |-> "none"]
  /\ fbw = [a \in Attempts |-> "none"]
  /\ cancelPc = "idle"
  /\ cancelRef = 0
  /\ cancels = 0
  /\ sPc = "idle"
  /\ sRef = 0
  /\ sFid = "none"
  /\ lastAction = "send"
  /\ retryOnShown = FALSE
  /\ startedWhileRemoving = FALSE
  /\ bIsRetry = FALSE
  /\ droppedFailure = FALSE
  /\ lostFailure = FALSE

StartSecondUpload(isRetry) ==
  /\ bIsRetry' = isRetry
  /\ startedWhileRemoving' = (cancelPc = "destroy")
  /\ IF queue # "none"                                 \* app/lib/methods/sendFileMessage/performUpload.ts:87
     THEN UNCHANGED queue /\ SetPc("B", "done")
     ELSE queue' = "B" /\ SetPc("B", "lookup")        \* app/lib/methods/sendFileMessage/performUpload.ts:93

TapRetry ==
  /\ pc["B"] = "idle"
  /\ rowLive /\ rowError                               \* app/containers/message/components/UploadStatus.tsx:133-134
  /\ lastAction' = "retry"
  /\ retryOnShown' = (rowFileId \in arrived)
  /\ StartSecondUpload(TRUE)
  /\ UNCHANGED <<rowVars, serverVars, ref, fid, fbw, cancelVars, settleVars, lostFailure>>

SendSameFileAgain ==
  /\ pc["B"] = "idle"
  /\ lastAction' = "send"
  /\ StartSecondUpload(FALSE)
  /\ UNCHANGED <<rowVars, serverVars, ref, fid, fbw, cancelVars, settleVars, retryOnShown, lostFailure>>

LookUpRecord(a) ==
  /\ pc[a] = "lookup"
  /\ IF rowLive                                        \* app/lib/methods/sendFileMessage/utils.ts:225-226
     THEN /\ ref' = [ref EXCEPT ![a] = rowGen]
          /\ IF rowFileId # "none" /\ rowFileId \in arrived /\ Mutant # "retryIgnoresShownFile"   \* app/lib/methods/sendFileMessage/utils.ts:228-229
             THEN SetPc(a, "destroyExisting")
             ELSE SetPc(a, "reset")
     ELSE UNCHANGED ref /\ SetPc(a, "insert")
  /\ UNCHANGED <<queue, rowVars, serverVars, fid, fbw, cancelVars, settleVars, userVars>>

ResetRecord(a) ==
  /\ pc[a] = "reset"
  /\ IF Live(ref[a])                                   \* WatermelonDB throws on update of a deleted record; utils.ts:174-188 has no deleted check
     THEN /\ rowError' = FALSE
          /\ rowFileId' = "none"
          /\ UNCHANGED <<rowGen, rowLive, droppedFailure, queue>>
          /\ SetPc(a, AfterRecord(a))
     ELSE UNCHANGED rowVars /\ Finish(a)               \* app/lib/methods/sendFileMessage/performUpload.ts:153-154,171
  /\ lostFailure' = (lostFailure \/ (~Live(ref[a]) /\ ~Cancelled(a)))
  /\ UNCHANGED <<serverVars, ref, fid, fbw, cancelVars, settleVars, intentVars>>

DestroyExistingRecord(a) ==
  /\ pc[a] = "destroyExisting"
  /\ DestroyRow(ref[a])                                \* app/lib/methods/sendFileMessage/utils.ts:233
  /\ IF a = "B" /\ bIsRetry                            \* app/lib/methods/sendFileMessage/utils.ts:234-236
     THEN Finish(a)
     ELSE UNCHANGED queue /\ SetPc(a, "insert")
  /\ UNCHANGED <<serverVars, ref, fid, fbw, cancelVars, settleVars, userVars>>

InsertRecord(a) ==
  /\ pc[a] = "insert"
  /\ IF rowLive
     THEN UNCHANGED <<rowVars, ref>> /\ Finish(a)
     ELSE /\ rowGen' = rowGen + 1                     \* app/lib/methods/sendFileMessage/utils.ts:191-208
          /\ rowLive' = TRUE
          /\ rowError' = FALSE
          /\ rowFileId' = "none"
          /\ ref' = [ref EXCEPT ![a] = rowGen + 1]
          /\ UNCHANGED <<queue, droppedFailure>>
          /\ SetPc(a, AfterRecord(a))
  /\ UNCHANGED <<serverVars, fid, fbw, cancelVars, settleVars, userVars>>

CheckDiscard(a) ==
  /\ pc[a] = "discardCheck"
  /\ IF queue = "none"                                 \* app/lib/methods/sendFileMessage/utils.ts:93
     THEN UNCHANGED queue /\ SetPc(a, "discardWrite")
     ELSE Finish(a)
  /\ UNCHANGED <<rowVars, serverVars, ref, fid, fbw, cancelVars, settleVars, userVars>>

DiscardCancelledRecord(a) ==
  /\ pc[a] = "discardWrite"
  /\ DestroyRowByUser(ref[a])                          \* app/lib/methods/sendFileMessage/utils.ts:94
  /\ Finish(a)
  /\ UNCHANGED <<serverVars, ref, fid, fbw, cancelVars, settleVars, userVars>>

PrepareRequest(a) ==
  /\ pc[a] = "prepare"
  /\ IF Cancelled(a)                                   \* app/lib/methods/sendFileMessage/performUpload.ts:116
     THEN Finish(a)
     ELSE UNCHANGED queue /\ SetPc(a, "sending")
  /\ UNCHANGED <<rowVars, serverVars, ref, fid, fbw, cancelVars, settleVars, userVars>>

UploadSucceeds(a) ==
  /\ pc[a] = "sending"
  /\ fid' = [fid EXCEPT ![a] = FileIdOf(a)]            \* app/lib/methods/sendFileMessage/performUpload.ts:126-127
  /\ SetPc(a, "afterSend")
  /\ UNCHANGED <<queue, rowVars, serverVars, ref, fbw, cancelVars, settleVars, userVars>>

UploadFails(a) ==
  /\ pc[a] = "sending"
  /\ SetPc(a, "catch")
  /\ UNCHANGED <<queue, rowVars, serverVars, ref, fid, fbw, cancelVars, settleVars, userVars>>

PlaceCachedCopy(a) ==
  /\ pc[a] = "afterSend"
  /\ IF Cancelled(a)                                   \* app/lib/methods/sendFileMessage/performUpload.ts:123,135
     THEN Finish(a)
     ELSE UNCHANGED queue /\ SetPc(a, "save")
  /\ UNCHANGED <<rowVars, serverVars, ref, fid, fbw, cancelVars, settleVars, userVars>>

SaveUploadedFile(a) ==
  /\ pc[a] = "save"
  /\ IF Live(ref[a])                                   \* app/lib/methods/sendFileMessage/utils.ts:155-164
     THEN rowFileId' = fid[a] /\ UNCHANGED <<rowGen, rowLive, rowError, droppedFailure>>
     ELSE UNCHANGED rowVars
  /\ IF Cancelled(a)                                   \* app/lib/methods/sendFileMessage/performUpload.ts:141
     THEN Finish(a)
     ELSE UNCHANGED queue /\ SetPc(a, "confirming")
  /\ UNCHANGED <<serverVars, ref, fid, fbw, cancelVars, settleVars, userVars>>

ConfirmSucceeds(a) ==
  /\ pc[a] = "confirming"
  /\ posted' = posted \cup {fid[a]}                    \* app/lib/methods/sendFileMessage/sendFileMessageV2.ts:41-54
  /\ SetPc(a, "removeOnArrival")
  /\ UNCHANGED <<queue, rowVars, arrived, ref, fid, fbw, cancelVars, settleVars, userVars>>

ConfirmFails(a) ==
  /\ pc[a] = "confirming"
  /\ SetPc(a, "catch")
  /\ UNCHANGED <<queue, rowVars, serverVars, ref, fid, fbw, cancelVars, settleVars, userVars>>

ConfirmAnswerLost(a) ==
  /\ pc[a] = "confirming"
  /\ posted' = posted \cup {fid[a]}
  /\ SetPc(a, "catch")
  /\ UNCHANGED <<queue, rowVars, arrived, ref, fid, fbw, cancelVars, settleVars, userVars>>

RemoveOnMessageArrival(a) ==
  /\ pc[a] = "removeOnArrival"
  /\ IF ~Cancelled(a) \/ Mutant = "destroyWithoutCancelCheck"   \* app/lib/methods/sendFileMessage/performUpload.ts:63
     THEN DestroyRow(ref[a])
     ELSE UNCHANGED rowVars
  /\ Finish(a)                                         \* app/lib/methods/sendFileMessage/performUpload.ts:146-148
  /\ UNCHANGED <<serverVars, ref, fid, fbw, cancelVars, settleVars, userVars>>

CatchUploadError(a) ==
  /\ pc[a] = "catch"
  /\ IF Cancelled(a) /\ Mutant # "noCancelCheckInCatch"   \* app/lib/methods/sendFileMessage/performUpload.ts:150
     THEN Finish(a) /\ UNCHANGED fbw
     ELSE /\ fbw' = [fbw EXCEPT ![a] = IF Live(ref[a]) THEN rowFileId ELSE "none"]   \* app/lib/methods/sendFileMessage/utils.ts:107
          /\ UNCHANGED queue
          /\ SetPc(a, "settleWait")
  /\ UNCHANGED <<rowVars, serverVars, ref, fid, cancelVars, settleVars, userVars>>

SettleWaitEnds(a) ==
  /\ pc[a] = "settleWait"
  /\ IF fid[a] # "none" /\ fid[a] \in arrived          \* app/lib/methods/sendFileMessage/fileMessage.ts:41,44-50
     THEN SetPc(a, "settleSent")
     ELSE SetPc(a, "settleNotSent")
  /\ UNCHANGED <<queue, rowVars, serverVars, ref, fid, fbw, cancelVars, settleVars, userVars>>

CanSettle(g, before, mayWrite) ==
  /\ Live(g)
  /\ (rowFileId = before \/ Mutant = "settleIgnoresFileIdChange")   \* app/lib/methods/sendFileMessage/utils.ts:110
  /\ (mayWrite \/ Mutant = "settleWithoutCanSettle")                 \* app/lib/methods/sendFileMessage/utils.ts:110

SettleRow(g, isSent) ==
  IF isSent
  THEN DestroyRow(g)                                   \* app/lib/methods/sendFileMessage/utils.ts:113-115
  ELSE rowError' = TRUE /\ UNCHANGED <<rowGen, rowLive, rowFileId, droppedFailure>>   \* app/lib/methods/sendFileMessage/utils.ts:117-121

SettleAttemptRecord(a) ==
  /\ pc[a] \in {"settleSent", "settleNotSent"}
  /\ IF CanSettle(ref[a], fbw[a], ~Cancelled(a))
     THEN SettleRow(ref[a], pc[a] = "settleSent")
     ELSE UNCHANGED rowVars
  /\ Finish(a)                                         \* app/lib/methods/sendFileMessage/performUpload.ts:164-171
  /\ lostFailure' = (lostFailure \/ (/\ pc[a] = "settleNotSent"
                                      /\ ~Cancelled(a)
                                      /\ ~(Live(ref[a]) /\ (rowError \/ CanSettle(ref[a], fbw[a], TRUE)))))
  /\ UNCHANGED <<serverVars, ref, fid, fbw, cancelVars, settleVars, intentVars>>

TapCancel ==
  /\ cancelPc = "idle"
  /\ cancels < MaxCancels
  /\ rowLive                                           \* app/containers/message/components/UploadStatus.tsx:146
  /\ queue' = IF Mutant = "cancelKeepsQueue" THEN queue ELSE "none"   \* app/lib/methods/sendFileMessage/utils.ts:46-48
  /\ cancelRef' = rowGen
  /\ cancelPc' = "destroy"
  /\ cancels' = cancels + 1
  /\ lastAction' = "cancel"
  /\ UNCHANGED <<rowVars, serverVars, attemptVars, settleVars, retryOnShown, startedWhileRemoving, bIsRetry, lostFailure>>

CancelDestroysRecord ==
  /\ cancelPc = "destroy"
  /\ DestroyRowByUser(cancelRef)                             \* app/lib/methods/sendFileMessage/utils.ts:49-55
  /\ cancelPc' = "idle"
  /\ UNCHANGED <<queue, serverVars, attemptVars, cancelRef, cancels, settleVars, userVars>>

OpenRoom ==
  /\ sPc = "idle"
  /\ sPc' = "fetch"
  /\ UNCHANGED <<queue, rowVars, serverVars, attemptVars, cancelVars, sRef, sFid, userVars>>

FetchInactiveUploads ==
  /\ sPc = "fetch"
  /\ IF rowLive /\ queue = "none"                      \* app/lib/methods/sendFileMessage/utils.ts:127
     THEN sRef' = rowGen /\ sFid' = rowFileId /\ sPc' = "wait"
     ELSE UNCHANGED <<sRef, sFid>> /\ sPc' = "done"
  /\ UNCHANGED <<queue, rowVars, serverVars, attemptVars, cancelVars, userVars>>

RoomSettleWaitEnds ==
  /\ sPc = "wait"
  /\ sPc' = IF sFid # "none" /\ sFid \in arrived THEN "sent" ELSE "notSent"
  /\ UNCHANGED <<queue, rowVars, serverVars, attemptVars, cancelVars, sRef, sFid, userVars>>

SettleInactiveRecord ==
  /\ sPc \in {"sent", "notSent"}
  /\ IF CanSettle(sRef, sFid, queue = "none")          \* app/lib/methods/sendFileMessage/utils.ts:130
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
  \/ LookUpRecord(a)
  \/ ResetRecord(a)
  \/ DestroyExistingRecord(a)
  \/ InsertRecord(a)
  \/ CheckDiscard(a)
  \/ DiscardCancelledRecord(a)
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
  \/ \E a \in Attempts : AttemptStep(a)
  \/ Done

Spec == Init /\ [][Next]_vars

LiveSpec == Spec /\ WF_vars(AppStep)

\* Once nothing is uploading, settling or cancelling, a Temp upload message on screen always shows Try again, never a progress bar that no upload drives.
NoStuckProgress == Quiescent => (rowLive => rowError)

\* After you tap Cancel or Remove on an upload, and nothing else is running, its Temp upload message is gone.
RemovedStaysGone == (Quiescent /\ lastAction = "cancel") => ~rowLive

\* When you tap Try again on a file whose message the Room already shows, the app does not post the file a second time.
RetryNeverRepostsShownFile == (Cardinality(posted) = 2) => ~retryOnShown

\* When you tap Try again on a file whose message the Room already shows, without tapping Remove just before, the app does not post the file a second time.
RetryAloneNeverRepostsShownFile == (Cardinality(posted) = 2) => ~(retryOnShown /\ ~startedWhileRemoving)

\* A send or retry that fails while you did not cancel it always leaves a Temp upload message with Try again.
FailedSendShowsTryAgain == ~lostFailure

\* A send or retry that fails while you did not cancel it, and that you did not start while a Remove was still deleting the same upload, leaves a Temp upload message with Try again.
FailedSendShowsTryAgainUnlessStartedWhileRemoving == lostFailure => startedWhileRemoving

\* The app never takes away a failed upload's Try again unless you removed it or the Room shows that upload's file.
FailedUploadKeptUntilShownOrRemoved == ~droppedFailure

\* A Temp upload message that shows Try again belongs to no running upload of that file.
FailedRowHasNoRunningUpload == (rowLive /\ rowError) => (queue = "none" \/ pc[queue] \in {"lookup", "reset", "destroyExisting"})

\* Every upload, Cancel and room settle the app starts eventually finishes, so no Temp upload message waits forever.
EventuallySettles == <>[]Quiescent
====
