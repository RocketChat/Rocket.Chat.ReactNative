---- MODULE ReturnedFileText ----

VARIABLES
  hasQuote,
  send,
  recording,
  action,
  quotes,
  captionInInput,
  held,
  draft,
  draftLoad,
  draftApplied,
  recordingAtReturn,
  actionAtReturn

atReturn == <<recordingAtReturn, actionAtReturn>>
drafts == <<draft, draftLoad, draftApplied>>
vars == <<hasQuote, send, recording, action, quotes, captionInInput, held, drafts, atReturn>>

\* app/containers/MessageComposer/hooks/useReturnUnsavedAttachments.ts, isComposerBusy: the file, its caption and its quote are held while each of these runs
ReturnWaitsForRecording == TRUE
ReturnWaitsForEdit == TRUE
ReturnWaitsForReaction == TRUE

\* TRUE when a returned file also waits for the Draft Message that components/ComposerInput.tsx loads when it mounts
ReturnWaitsForDraft == FALSE

NoDraft == [caption |-> FALSE, quotes |-> {}]

\* serializeDraft in app/containers/MessageComposer/hooks/useAutoSaveDraft.ts
SavedDraft ==
  CASE action = "edit" -> draft
    [] action = "react" -> [caption |-> captionInInput, quotes |-> {"reacted"}]
    [] OTHER -> [caption |-> captionInInput, quotes |-> quotes]

\* The draft loads before the next tap: the Subscription is in WatermelonDB's RecordCache, so loadDraftMessage waits only for promises.
CanTap == draftLoad # "loading"

Init ==
  /\ hasQuote \in BOOLEAN
  /\ send = "idle"
  /\ recording = FALSE
  /\ action = IF hasQuote THEN "quote" ELSE "none"
  /\ quotes = IF hasQuote THEN {"sent"} ELSE {}
  /\ captionInInput = TRUE
  /\ held = FALSE
  /\ draft = NoDraft
  /\ draftLoad = "idle"
  /\ draftApplied = FALSE
  /\ recordingAtReturn = FALSE
  /\ actionAtReturn = "none"

\* handleSendMessage in MessageComposer.tsx: the input, the attachments and the quote clear at the tap; getTextAndClear saves the draft before it clears
TapSend ==
  /\ send = "idle"
  /\ send' = "pending"
  /\ action' = "none"
  /\ quotes' = {}
  /\ captionInInput' = FALSE
  /\ draft' = SavedDraft
  /\ UNCHANGED <<hasQuote, recording, held, draftLoad, draftApplied, atReturn>>

\* Only a quote, a recording, an edit or a reaction that starts before the file returns is modeled.
QuoteAnother ==
  /\ send = "pending"
  /\ CanTap
  /\ action \in {"none", "quote"}                 \* requestQuote in MessageActionStore.tsx
  /\ "other" \notin quotes
  /\ action' = "quote"
  /\ quotes' = quotes \union {"other"}
  /\ UNCHANGED <<hasQuote, send, recording, captionInInput, held, drafts, atReturn>>

\* useAutoSaveDraft.ts: every 3 seconds with focus, and each time the input gets or loses focus
SaveDraft ==
  /\ send = "pending"
  /\ CanTap
  /\ ~recording
  /\ draft # SavedDraft
  /\ draft' = SavedDraft
  /\ UNCHANGED <<hasQuote, send, recording, action, quotes, captionInInput, held, draftLoad, draftApplied, atReturn>>

\* While editing, the mic shows only for a Message without text.
StartRecording ==
  /\ ~recording
  /\ CanTap
  /\ send = "pending"                             \* components/Buttons/MicOrSendButton.tsx: no mic while the composer has text or a file
  /\ recording' = TRUE                            \* components/MessageComposerContent.tsx: RecordAudio replaces ComposerInput
  /\ captionInInput' = FALSE
  /\ draft' = SavedDraft                          \* useAutoSaveDraft.ts: the effect cleanup saves the draft on unmount
  /\ draftLoad' = "idle"
  /\ UNCHANGED <<hasQuote, send, action, quotes, held, draftApplied, atReturn>>

StartEdit ==
  /\ send = "pending"
  /\ CanTap
  /\ action = "none"                              \* requestEditing in MessageActionStore.tsx
  /\ action' = "edit"
  /\ UNCHANGED <<hasQuote, send, recording, quotes, captionInInput, held, drafts, atReturn>>

StartReacting ==
  /\ send = "pending"
  /\ CanTap
  /\ action = "none"                              \* app/views/RoomView/hooks/useMessageActions.tsx: onReactionInit
  /\ action' = "react"
  /\ UNCHANGED <<hasQuote, send, recording, quotes, captionInInput, held, drafts, atReturn>>

Busy(isRecording, kind, load) ==
  \/ isRecording /\ ReturnWaitsForRecording
  \/ kind = "edit" /\ ReturnWaitsForEdit
  \/ kind = "react" /\ ReturnWaitsForReaction
  \/ load = "loading" /\ ReturnWaitsForDraft

\* setInput throws without a mounted input, before the quote is requested; requestQuote does nothing during an edit or a reaction.
PutBack(isRecording, kind, quoted) ==
  /\ captionInInput' = ~isRecording
  /\ IF hasQuote /\ ~isRecording /\ kind \in {"none", "quote"}
       THEN /\ action' = "quote"
            /\ quotes' = quoted \union {"sent"}
       ELSE /\ action' = kind
            /\ quotes' = quoted

\* The upload record could not be saved.
FileReturns ==
  /\ send = "pending"
  /\ send' = "returned"
  /\ recordingAtReturn' = recording
  /\ actionAtReturn' = action
  /\ held' = Busy(recording, action, draftLoad)
  /\ IF held'
       THEN UNCHANGED <<action, quotes, captionInInput>>
       ELSE PutBack(recording, action, quotes)
  /\ UNCHANGED <<hasQuote, recording, drafts>>

\* The effects of components/ComposerInput.tsx run before the effect of useReturnUnsavedAttachments, which is in its parent.
Ends(isRecording, kind, quoted, captionLeft, load) ==
  /\ held' = (held /\ Busy(isRecording, kind, load))
  /\ draftLoad' = load
  /\ IF held /\ ~held'
       THEN PutBack(isRecording, kind, quoted)
       ELSE /\ action' = kind
            /\ quotes' = quoted
            /\ captionInInput' = captionLeft

LoadStarts == IF draft = NoDraft THEN "idle" ELSE "loading"

\* cancelRecording in components/RecordAudio/RecordAudio.tsx: ComposerInput mounts again, empty or with the edited Message.
\* It loads the draft on mount, or after the edit when it mounts during one (components/ComposerInput.tsx, the draft effect).
EndRecording ==
  /\ recording
  /\ recording' = FALSE
  /\ Ends(FALSE, action, quotes, FALSE, IF action = "edit" THEN "afterEdit" ELSE LoadStarts)
  /\ UNCHANGED <<hasQuote, send, draft, draftApplied, atReturn>>

\* The input clears itself when an edit ends (components/ComposerInput.tsx, the edit effect). Saving the edit ends it the same way.
CancelEdit ==
  /\ action = "edit"
  /\ CanTap
  /\ ~recording                                   \* components/MessageComposerContent.tsx: no cancel button while recording
  /\ Ends(FALSE, "none", {}, FALSE, IF draftLoad = "afterEdit" THEN LoadStarts ELSE draftLoad)
  /\ UNCHANGED <<hasQuote, send, recording, draft, draftApplied, atReturn>>

\* app/views/RoomView/hooks/useReactionActions.ts: onReactionClose
CloseReactionPicker ==
  /\ action = "react"
  /\ CanTap
  /\ Ends(recording, "none", {}, captionInInput, draftLoad)
  /\ UNCHANGED <<hasQuote, send, recording, draft, draftApplied, atReturn>>

\* setDraftMessage in components/ComposerInput.tsx: the draft replaces the text, and its quotes replace the quotes
DraftLoads ==
  /\ draftLoad = "loading"
  /\ draftApplied' = TRUE
  /\ IF draft.quotes = {}
       THEN Ends(FALSE, action, quotes, draft.caption, "idle")
       ELSE Ends(FALSE, "quote", draft.quotes, draft.caption, "idle")
  /\ UNCHANGED <<hasQuote, send, recording, draft, atReturn>>

OnlyWriting == send = "returned" /\ CanTap /\ ~recording /\ action \in {"none", "quote"}

Done ==
  /\ OnlyWriting
  /\ UNCHANGED vars

Next ==
  \/ TapSend
  \/ QuoteAnother
  \/ SaveDraft
  \/ StartRecording
  \/ StartEdit
  \/ StartReacting
  \/ FileReturns
  \/ EndRecording
  \/ CancelEdit
  \/ CloseReactionPicker
  \/ DraftLoads
  \/ Done

Spec == Init /\ [][Next]_vars

CaptionAndQuoteBack == captionInInput /\ (hasQuote => "sent" \in quotes)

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
====
