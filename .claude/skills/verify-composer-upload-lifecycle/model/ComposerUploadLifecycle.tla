---- MODULE ComposerUploadLifecycle ----
EXTENDS Integers

Taps == {"tap1", "tap2"}
Runs == Taps \cup {"retry"}
Settled == {"idle", "done"}

VARIABLES
  hasQuote,
  editing,
  composerFile,
  composerText,
  record,
  recordText,
  queueOwner,
  stage,
  carriesText,
  delivered,
  deliveredText,
  cancelled,
  sentAfterCancel

vars == <<hasQuote, editing, composerFile, composerText, record, recordText, queueOwner, stage,
          carriesText, delivered, deliveredText, cancelled, sentAfterCancel>>

outcomes == <<delivered, deliveredText, cancelled, sentAfterCancel>>
composer == <<composerFile, composerText>>
upload == <<record, recordText, queueOwner>>

\* app/lib/database/model/Upload.ts and app/lib/database/schema/app.ts: the msg column, which asPlain() returns
RecordKeepsText == TRUE

\* app/containers/MessageComposer/MessageComposer.tsx:163-165: only a file whose upload record was not saved comes back
FailedUploadReturnsText == FALSE

\* handleSendMessage in app/containers/MessageComposer/MessageComposer.tsx: clearAttachments() runs before prepareQuoteMessage is awaited
ClearsFileBeforeQuoting == TRUE

\* app/lib/methods/sendFileMessage/utils.ts:120-121: a create that fails because the record exists is an UploadNotSavedError too
SecondCreateReturnsFile == TRUE

\* app/containers/MessageComposer/hooks/useReturnUnsavedAttachments.ts holds the file and its text until the edit ends
ReturnWaitsForEdit == TRUE

Init ==
  /\ hasQuote \in BOOLEAN
  /\ editing = FALSE
  /\ composerFile = TRUE
  /\ composerText = TRUE
  /\ record = "none"
  /\ recordText = FALSE
  /\ queueOwner = "none"
  /\ stage = [r \in Runs |-> "idle"]
  /\ carriesText = [r \in Runs |-> FALSE]
  /\ delivered = 0
  /\ deliveredText = FALSE
  /\ cancelled = FALSE
  /\ sentAfterCancel = FALSE

TapSend(r) ==
  /\ stage[r] = "idle"
  /\ r = "tap2" => stage["tap1"] # "idle"
  /\ ~editing                                                  \* MessageComposer.tsx:134
  /\ composerFile                                              \* MessageComposer.tsx:145
  /\ carriesText' = [carriesText EXCEPT ![r] = composerText]   \* MessageComposer.tsx:132
  /\ composerText' = FALSE
  /\ IF hasQuote                                               \* MessageComposer.tsx:148
       THEN /\ stage' = [stage EXCEPT ![r] = "quoting"]
            /\ composerFile' = ~ClearsFileBeforeQuoting
       ELSE /\ stage' = [stage EXCEPT ![r] = "finding"]
            /\ composerFile' = FALSE
  /\ UNCHANGED <<hasQuote, editing, upload, outcomes>>

\* A Message is edited while a send runs. Only orders where the edit replaces no text of the user are modeled.
StartEdit ==
  /\ ~editing
  /\ \E r \in Runs : stage[r] \notin Settled
  /\ \A r \in Taps : stage[r] = "quoting" => ClearsFileBeforeQuoting   \* MessageActionStore.tsx:26: no edit while quoting
  /\ ~composerText
  /\ editing' = TRUE
  /\ UNCHANGED <<hasQuote, composer, upload, stage, carriesText, outcomes>>

\* The input clears itself when an edit ends (ComposerInput.tsx, the edit effect).
EndEdit ==
  /\ editing
  /\ editing' = FALSE
  /\ composerText' = FALSE
  /\ UNCHANGED <<hasQuote, composerFile, upload, stage, carriesText, outcomes>>

QuotePrepared(r) ==
  /\ stage[r] = "quoting"
  /\ stage' = [stage EXCEPT ![r] = "finding"]
  /\ composerFile' = IF ClearsFileBeforeQuoting THEN composerFile ELSE FALSE   \* MessageComposer.tsx:152
  /\ UNCHANGED <<hasQuote, editing, composerText, upload, carriesText, outcomes>>

FindUploadRecord(r) ==
  /\ stage[r] = "finding"
  /\ IF record = "none"
       THEN /\ stage' = [stage EXCEPT ![r] = "missed"]
            /\ UNCHANGED record
       \* sendFileMessage/utils.ts:91-94: "Upload in progress" alert, nothing is sent or returned
       ELSE IF queueOwner # "none" /\ r # "retry"
         THEN /\ stage' = [stage EXCEPT ![r] = "done"]
              /\ UNCHANGED record
         \* sendFileMessage/utils.ts:95-101: the stored record is reset and reused
         ELSE /\ stage' = [stage EXCEPT ![r] = "preparing"]
              /\ record' = "uploading"
  /\ recordText' = IF stage'[r] = "preparing" THEN RecordKeepsText /\ carriesText[r] ELSE recordText
  /\ UNCHANGED <<hasQuote, editing, composer, queueOwner, carriesText, outcomes>>

\* sendFileMessage/utils.ts:103-122; when it throws, persistUploadError (sendFileMessageV2.ts:103) marks the record that another send saved
CreateUploadRecord(r, writes) ==
  /\ stage[r] = "missed"
  /\ IF writes /\ record = "none"
       THEN /\ record' = "uploading"
            /\ recordText' = (RecordKeepsText /\ carriesText[r])
            /\ stage' = [stage EXCEPT ![r] = "preparing"]
       ELSE /\ record' = IF record # "none" /\ SecondCreateReturnsFile THEN "failed" ELSE record
            /\ UNCHANGED recordText
            /\ stage' = [stage EXCEPT ![r] =
                 IF record # "none" /\ ~SecondCreateReturnsFile THEN "done" ELSE "unsaved"]
  /\ UNCHANGED <<hasQuote, editing, composer, queueOwner, carriesText, outcomes>>

\* useReturnUnsavedAttachments.ts; a retry only logs (UploadProgress.tsx:169-171)
UnsavedFileReturns(r) ==
  /\ stage[r] = "unsaved"
  /\ r # "retry" /\ ReturnWaitsForEdit => ~editing
  /\ stage' = [stage EXCEPT ![r] = "done"]
  /\ IF r = "retry"
       THEN UNCHANGED composer
       ELSE /\ composerFile' = TRUE
            /\ composerText' = carriesText[r]
  /\ UNCHANGED <<hasQuote, editing, upload, carriesText, outcomes>>

\* sendFileMessageV2.ts:48-72, sendFileMessage.ts:44-93: no check that the record is still stored
UploadStarts(r) ==
  /\ stage[r] = "preparing"
  /\ stage' = [stage EXCEPT ![r] = "sending"]
  /\ queueOwner' = r
  /\ UNCHANGED <<hasQuote, editing, composer, record, recordText, carriesText, outcomes>>

\* sendFileMessageV2.ts:73-97: the message is posted, then the record is destroyed
ServerAccepts(r) ==
  /\ stage[r] = "sending"
  /\ stage' = [stage EXCEPT ![r] = "done"]
  /\ delivered' = delivered + 1
  /\ deliveredText' = (deliveredText \/ carriesText[r])
  /\ sentAfterCancel' = (sentAfterCancel \/ cancelled)
  /\ record' = "none"
  /\ recordText' = FALSE
  /\ queueOwner' = IF queueOwner = r THEN "none" ELSE queueOwner   \* utils.ts:31-35
  /\ UNCHANGED <<hasQuote, editing, composer, carriesText, cancelled>>

\* sendFileMessageV2.ts:98-110: preparing or sending failed after the record was saved
UploadFails(r) ==
  /\ stage[r] \in {"preparing", "sending"}
  /\ FailedUploadReturnsText /\ ReturnWaitsForEdit => ~editing
  /\ stage' = [stage EXCEPT ![r] = "done"]
  /\ IF stage[r] = "sending" /\ queueOwner # r                 \* utils.ts:28-29
       THEN UNCHANGED <<record, queueOwner, composerText>>
       ELSE /\ record' = IF record = "none" THEN "none" ELSE "failed"   \* utils.ts:63-66
            /\ queueOwner' = IF queueOwner = r THEN "none" ELSE queueOwner
            /\ composerText' = (composerText \/ (FailedUploadReturnsText /\ carriesText[r]))
  /\ UNCHANGED <<hasQuote, editing, composerFile, recordText, carriesText, outcomes>>

\* RoomView/components/UploadProgress.tsx:138-156, sendFileMessage/utils.ts:37-58
CancelUpload ==
  /\ record # "none"
  /\ record' = "none"
  /\ recordText' = FALSE
  /\ queueOwner' = "none"
  /\ stage' = [r \in Runs |-> IF queueOwner = r THEN "done" ELSE stage[r]]
  /\ cancelled' = TRUE
  /\ UNCHANGED <<hasQuote, editing, composer, carriesText, delivered, deliveredText, sentAfterCancel>>

\* RoomView/components/UploadProgress.tsx:158-172
TapTryAgain ==
  /\ record = "failed"                                         \* UploadProgress.tsx:177, 220
  /\ stage["retry"] = "idle"
  /\ record' = "uploading"
  /\ stage' = [stage EXCEPT !["retry"] = "finding"]
  /\ carriesText' = [carriesText EXCEPT !["retry"] = recordText]
  /\ UNCHANGED <<hasQuote, editing, composer, recordText, queueOwner, outcomes>>

Done ==
  /\ \A r \in Runs : stage[r] \in Settled
  /\ UNCHANGED vars

Next ==
  \/ \E r \in Taps : TapSend(r)
  \/ \E r \in Taps : QuotePrepared(r)
  \/ \E r \in Runs : FindUploadRecord(r)
  \/ \E r \in Runs, writes \in BOOLEAN : CreateUploadRecord(r, writes)
  \/ \E r \in Runs : UnsavedFileReturns(r)
  \/ \E r \in Runs : UploadStarts(r)
  \/ \E r \in Runs : ServerAccepts(r)
  \/ \E r \in Runs : UploadFails(r)
  \/ StartEdit
  \/ EndEdit
  \/ CancelUpload
  \/ TapTryAgain
  \/ Done

Spec == Init /\ [][Next]_vars

Working(r) == stage[r] \notin Settled

\* A file that comes back to the composer is not also uploading, waiting for Try again, sent or cancelled.
ReturnedFileIsNowhereElse ==
  composerFile => record = "none" /\ delivered = 0 /\ ~cancelled

\* A file you tapped Send on is never lost: a send still holds it, or it is in the composer, in the upload banner, sent, or cancelled by you.
FileNeverLost ==
  \/ composerFile
  \/ record # "none"
  \/ delivered > 0
  \/ cancelled
  \/ \E r \in Runs : Working(r)

\* The text and quote you sent with a file are never lost: a send still carries them, or they are in the composer, saved with the upload so Try again sends them, sent, or cancelled by you.
TypedTextNeverLost ==
  \/ composerText
  \/ recordText
  \/ deliveredText
  \/ cancelled
  \/ \E r \in Runs : Working(r) /\ carriesText[r]

\* The same file is posted to the room at most once.
SentAtMostOnce == delivered <= 1

\* A file whose upload you cancelled is not sent afterwards.
CancelledFileIsNotSent == ~sentAfterCancel
====
