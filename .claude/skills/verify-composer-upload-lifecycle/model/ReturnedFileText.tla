---- MODULE ReturnedFileText ----
EXTENDS Sequences

VARIABLES
  hasQuote,
  send,
  secondSend,
  recording,
  action,
  quotes,
  captions,
  held,
  draft,
  draftLoad,
  draftApplied,
  recordingAtReturn,
  actionAtReturn,
  lastReturned

atReturn == <<recordingAtReturn, actionAtReturn, lastReturned>>
drafts == <<draft, draftLoad, draftApplied>>
vars == <<hasQuote, send, secondSend, recording, action, quotes, captions, held, drafts, atReturn>>

\* app/containers/MessageComposer/hooks/useReturnUnsavedAttachments.ts, isComposerBusy: the file, its caption and its quote are held while each of these runs
ReturnWaitsForRecording == TRUE
ReturnWaitsForEdit == TRUE
ReturnWaitsForReaction == TRUE

\* TRUE when a returned file also waits for the Draft Message that components/ComposerInput.tsx loads when it mounts
ReturnWaitsForDraft == FALSE

\* setInput in components/ComposerInput.tsx replaces the text, so the caption of each returned file replaces the one before it.
ReturnKeepsOtherCaptions == FALSE

NoDraft == [captions |-> {}, quotes |-> {}]

\* serializeDraft in app/containers/MessageComposer/hooks/useAutoSaveDraft.ts
SavedDraft ==
  CASE action = "edit" -> draft
    [] action = "react" -> [captions |-> captions, quotes |-> {"reacted"}]
    [] OTHER -> [captions |-> captions, quotes |-> quotes]

\* The draft loads before the next tap: the Subscription is in WatermelonDB's RecordCache, so loadDraftMessage waits only for promises.
CanTap == draftLoad # "loading"

Init ==
  /\ hasQuote \in BOOLEAN
  /\ send = "idle"
  /\ secondSend = "idle"
  /\ recording = FALSE
  /\ action = IF hasQuote THEN "quote" ELSE "none"
  /\ quotes = IF hasQuote THEN {"sent"} ELSE {}
  /\ captions = {"first"}
  /\ held = <<>>
  /\ draft = NoDraft
  /\ draftLoad = "idle"
  /\ draftApplied = FALSE
  /\ recordingAtReturn = FALSE
  /\ actionAtReturn = "none"
  /\ lastReturned = "none"

\* handleSendMessage in MessageComposer.tsx: the input, the attachments and the quote clear at the tap; getTextAndClear saves the draft before it clears
TapSend ==
  /\ send = "idle"
  /\ send' = "pending"
  /\ action' = "none"
  /\ quotes' = {}
  /\ captions' = {}
  /\ draft' = SavedDraft
  /\ UNCHANGED <<hasQuote, secondSend, recording, held, draftLoad, draftApplied, atReturn>>

\* You attach a second file, type its caption and tap Send while the first upload is not saved yet.
TapSendAgain ==
  /\ send = "pending"
  /\ secondSend = "idle"
  /\ CanTap
  /\ ~recording
  /\ action = "none"
  /\ secondSend' = "pending"
  /\ captions' = {}
  /\ draft' = [captions |-> {"second"}, quotes |-> {}]
  /\ UNCHANGED <<hasQuote, send, recording, action, quotes, held, draftLoad, draftApplied, atReturn>>

NothingReturned == send = "pending" /\ secondSend # "returned"

\* Only a quote, a recording, an edit or a reaction that starts before the file returns is modeled.
QuoteAnother ==
  /\ NothingReturned
  /\ CanTap
  /\ action \in {"none", "quote"}                 \* requestQuote in MessageActionStore.tsx
  /\ "other" \notin quotes
  /\ action' = "quote"
  /\ quotes' = quotes \union {"other"}
  /\ UNCHANGED <<hasQuote, send, secondSend, recording, captions, held, drafts, atReturn>>

\* useAutoSaveDraft.ts: every 3 seconds with focus, and each time the input gets or loses focus
SaveDraft ==
  /\ NothingReturned
  /\ CanTap
  /\ ~recording
  /\ draft # SavedDraft
  /\ draft' = SavedDraft
  /\ UNCHANGED <<hasQuote, send, secondSend, recording, action, quotes, captions, held, draftLoad, draftApplied, atReturn>>

\* While editing, the mic shows only for a Message without text.
StartRecording ==
  /\ ~recording
  /\ CanTap
  /\ NothingReturned                             \* components/Buttons/MicOrSendButton.tsx: no mic while the composer has text or a file
  /\ recording' = TRUE                            \* components/MessageComposerContent.tsx: RecordAudio replaces ComposerInput
  /\ captions' = {}
  /\ draft' = SavedDraft                          \* useAutoSaveDraft.ts: the effect cleanup saves the draft on unmount
  /\ draftLoad' = "idle"
  /\ UNCHANGED <<hasQuote, send, secondSend, action, quotes, held, draftApplied, atReturn>>

StartEdit ==
  /\ NothingReturned
  /\ CanTap
  /\ action = "none"                              \* requestEditing in MessageActionStore.tsx
  /\ action' = "edit"
  /\ UNCHANGED <<hasQuote, send, secondSend, recording, quotes, captions, held, drafts, atReturn>>

StartReacting ==
  /\ NothingReturned
  /\ CanTap
  /\ action = "none"                              \* app/views/RoomView/hooks/useMessageActions.tsx: onReactionInit
  /\ action' = "react"
  /\ UNCHANGED <<hasQuote, send, secondSend, recording, quotes, captions, held, drafts, atReturn>>

Busy(isRecording, kind, load) ==
  \/ isRecording /\ ReturnWaitsForRecording
  \/ kind = "edit" /\ ReturnWaitsForEdit
  \/ kind = "react" /\ ReturnWaitsForReaction
  \/ load = "loading" /\ ReturnWaitsForDraft

\* setInput throws without a mounted input, before the quote is requested; requestQuote does nothing during an edit or a reaction.
PutBack(returned, isRecording, kind, quoted, captionsLeft) ==
  LET returnedCaptions == {returned[i] : i \in DOMAIN returned}
      quoteReturns == hasQuote /\ "first" \in returnedCaptions
  IN /\ captions' = CASE isRecording -> {}
                      [] ReturnKeepsOtherCaptions -> captionsLeft \union returnedCaptions
                      [] OTHER -> {returned[Len(returned)]}
     /\ IF quoteReturns /\ ~isRecording /\ kind \in {"none", "quote"}
          THEN /\ action' = "quote"
               /\ quotes' = quoted \union {"sent"}
          ELSE /\ action' = kind
               /\ quotes' = quoted

Returns(file) ==
  /\ recordingAtReturn' = (recordingAtReturn \/ recording)
  /\ actionAtReturn' = IF action \in {"edit", "react"} THEN action ELSE actionAtReturn
  /\ lastReturned' = file
  /\ IF Busy(recording, action, draftLoad)
       THEN /\ held' = Append(held, file)
            /\ UNCHANGED <<action, quotes, captions>>
       ELSE /\ held' = <<>>
            /\ PutBack(Append(held, file), recording, action, quotes, captions)
  /\ UNCHANGED <<hasQuote, recording, drafts>>

\* The upload record could not be saved.
FileReturns ==
  /\ send = "pending"
  /\ send' = "returned"
  /\ Returns("first")
  /\ UNCHANGED secondSend

SecondFileReturns ==
  /\ secondSend = "pending"
  /\ secondSend' = "returned"
  /\ Returns("second")
  /\ UNCHANGED send

\* The effects of components/ComposerInput.tsx run before the effect of useReturnUnsavedAttachments, which is in its parent.
Ends(isRecording, kind, quoted, captionsLeft, load) ==
  /\ draftLoad' = load
  /\ IF held # <<>> /\ ~Busy(isRecording, kind, load)
       THEN /\ held' = <<>>
            /\ PutBack(held, isRecording, kind, quoted, captionsLeft)
       ELSE /\ UNCHANGED held
            /\ action' = kind
            /\ quotes' = quoted
            /\ captions' = captionsLeft

LoadStarts == IF draft = NoDraft THEN "idle" ELSE "loading"

\* cancelRecording in components/RecordAudio/RecordAudio.tsx: ComposerInput mounts again, empty or with the edited Message.
\* It loads the draft on mount, or after the edit when it mounts during one (components/ComposerInput.tsx, the draft effect).
EndRecording ==
  /\ recording
  /\ recording' = FALSE
  /\ Ends(FALSE, action, quotes, {}, IF action = "edit" THEN "afterEdit" ELSE LoadStarts)
  /\ UNCHANGED <<hasQuote, send, secondSend, draft, draftApplied, atReturn>>

\* The input clears itself when an edit ends (components/ComposerInput.tsx, the edit effect). Saving the edit ends it the same way.
CancelEdit ==
  /\ action = "edit"
  /\ CanTap
  /\ ~recording                                   \* components/MessageComposerContent.tsx: no cancel button while recording
  /\ Ends(FALSE, "none", {}, {}, IF draftLoad = "afterEdit" THEN LoadStarts ELSE draftLoad)
  /\ UNCHANGED <<hasQuote, send, secondSend, recording, draft, draftApplied, atReturn>>

\* app/views/RoomView/hooks/useReactionActions.ts: onReactionClose
CloseReactionPicker ==
  /\ action = "react"
  /\ CanTap
  /\ Ends(recording, "none", {}, captions, draftLoad)
  /\ UNCHANGED <<hasQuote, send, secondSend, recording, draft, draftApplied, atReturn>>

\* setDraftMessage in components/ComposerInput.tsx: the draft replaces the text, and its quotes replace the quotes
DraftLoads ==
  /\ draftLoad = "loading"
  /\ draftApplied' = TRUE
  /\ IF draft.quotes = {}
       THEN Ends(FALSE, action, quotes, draft.captions, "idle")
       ELSE Ends(FALSE, "quote", draft.quotes, draft.captions, "idle")
  /\ UNCHANGED <<hasQuote, send, secondSend, recording, draft, atReturn>>

OnlyWriting == send = "returned" /\ secondSend # "pending" /\ CanTap /\ ~recording /\ action \in {"none", "quote"}

Done ==
  /\ OnlyWriting
  /\ UNCHANGED vars

Next ==
  \/ TapSend
  \/ TapSendAgain
  \/ QuoteAnother
  \/ SaveDraft
  \/ StartRecording
  \/ StartEdit
  \/ StartReacting
  \/ FileReturns
  \/ SecondFileReturns
  \/ EndRecording
  \/ CancelEdit
  \/ CloseReactionPicker
  \/ DraftLoads
  \/ Done

Spec == Init /\ [][Next]_vars

\* The caption of the file that came back last. ReturnedCaptionsKeepEachOther covers the captions of the files before it.
CaptionAndQuoteBack == lastReturned \in captions /\ (hasQuote => "sent" \in quotes)

\* After a file that was never saved comes back while you record audio, its caption and quote are in the composer once the recording ends.
RecordingKeepsCaptionAndQuote ==
  OnlyWriting /\ ~draftApplied /\ recordingAtReturn => CaptionAndQuoteBack

\* After a file that was never saved comes back while you edit a Message, its caption and quote are in the composer once you cancel the edit.
EditKeepsCaptionAndQuote ==
  OnlyWriting /\ ~draftApplied /\ actionAtReturn = "edit" => CaptionAndQuoteBack

\* After a file that was never saved comes back while the reaction picker is open, its caption and quote are in the composer once the picker closes.
ReactionPickerKeepsCaptionAndQuote ==
  OnlyWriting /\ ~draftApplied /\ actionAtReturn = "react" => CaptionAndQuoteBack

\* After a file that was never saved comes back, its caption and quote are in the composer once the Draft Message has loaded.
DraftLoadKeepsCaptionAndQuote ==
  OnlyWriting /\ draftApplied => CaptionAndQuoteBack

\* After two files that were never saved come back, the captions of both are in the composer.
ReturnedCaptionsKeepEachOther ==
  OnlyWriting /\ secondSend = "returned" => {"first", "second"} \subseteq captions
====
