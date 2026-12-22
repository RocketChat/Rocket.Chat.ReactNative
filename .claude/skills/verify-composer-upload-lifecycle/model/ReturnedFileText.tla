---- MODULE ReturnedFileText ----

VARIABLES
  hasQuote,
  send,
  recording,
  action,
  captionInInput,
  held,
  recordingAtReturn,
  actionAtReturn

atReturn == <<recordingAtReturn, actionAtReturn>>
vars == <<hasQuote, send, recording, action, captionInInput, held, atReturn>>

\* app/containers/MessageComposer/hooks/useReturnUnsavedAttachments.ts, isComposerBusy: the file, its caption and its quote are held while each of these runs
ReturnWaitsForRecording == TRUE
ReturnWaitsForEdit == TRUE
ReturnWaitsForReaction == TRUE

Init ==
  /\ hasQuote \in BOOLEAN
  /\ send = "idle"
  /\ recording = FALSE
  /\ action = IF hasQuote THEN "quote" ELSE "none"
  /\ captionInInput = TRUE
  /\ held = FALSE
  /\ recordingAtReturn = FALSE
  /\ actionAtReturn = "none"

\* handleSendMessage in MessageComposer.tsx: the input, the attachments and the quote clear at the tap
TapSend ==
  /\ send = "idle"
  /\ send' = "pending"
  /\ action' = "none"
  /\ captionInInput' = FALSE
  /\ UNCHANGED <<hasQuote, recording, held, atReturn>>

\* While editing, the mic shows only for a Message without text.
StartRecording ==
  /\ ~recording
  /\ send = "pending"                             \* components/Buttons/MicOrSendButton.tsx: no mic while the composer has text or a file
  /\ recording' = TRUE                            \* components/MessageComposerContent.tsx: RecordAudio replaces ComposerInput
  /\ UNCHANGED <<hasQuote, send, action, captionInInput, held, atReturn>>

\* Only an edit or a reaction that starts before the file returns is modeled.
StartEdit ==
  /\ send = "pending"
  /\ action = "none"                              \* requestEditing in MessageActionStore.tsx
  /\ action' = "edit"
  /\ UNCHANGED <<hasQuote, send, recording, captionInInput, held, atReturn>>

StartReacting ==
  /\ send = "pending"
  /\ action = "none"                              \* app/views/RoomView/hooks/useMessageActions.tsx: onReactionInit
  /\ action' = "react"
  /\ UNCHANGED <<hasQuote, send, recording, captionInInput, held, atReturn>>

Busy(isRecording, kind) ==
  \/ isRecording /\ ReturnWaitsForRecording
  \/ kind = "edit" /\ ReturnWaitsForEdit
  \/ kind = "react" /\ ReturnWaitsForReaction

\* setInput throws without a mounted input, before the quote is requested; requestQuote does nothing during an edit or a reaction.
PutBack(isRecording, kind) ==
  /\ captionInInput' = ~isRecording
  /\ action' = IF hasQuote /\ ~isRecording /\ kind = "none" THEN "quote" ELSE kind

\* The upload record could not be saved.
FileReturns ==
  /\ send = "pending"
  /\ send' = "returned"
  /\ recordingAtReturn' = recording
  /\ actionAtReturn' = action
  /\ held' = Busy(recording, action)
  /\ IF held'
       THEN UNCHANGED <<action, captionInInput>>
       ELSE PutBack(recording, action)
  /\ UNCHANGED <<hasQuote, recording>>

Ends(isRecording, kind, captionLeft) ==
  /\ held' = (held /\ Busy(isRecording, kind))
  /\ IF held /\ ~held'
       THEN PutBack(isRecording, kind)
       ELSE /\ action' = kind
            /\ captionInInput' = captionLeft

\* cancelRecording in components/RecordAudio/RecordAudio.tsx: ComposerInput mounts again, empty or with the edited Message
EndRecording ==
  /\ recording
  /\ recording' = FALSE
  /\ Ends(FALSE, action, FALSE)
  /\ UNCHANGED <<hasQuote, send, atReturn>>

\* The input clears itself when an edit ends (components/ComposerInput.tsx, the edit effect). Saving the edit ends it the same way.
CancelEdit ==
  /\ action = "edit"
  /\ ~recording                                   \* components/MessageComposerContent.tsx: no cancel button while recording
  /\ Ends(FALSE, "none", FALSE)
  /\ UNCHANGED <<hasQuote, send, recording, atReturn>>

\* app/views/RoomView/hooks/useReactionActions.ts: onReactionClose
CloseReactionPicker ==
  /\ action = "react"
  /\ Ends(recording, "none", captionInInput)
  /\ UNCHANGED <<hasQuote, send, recording, atReturn>>

OnlyWriting == send = "returned" /\ ~recording /\ action \in {"none", "quote"}

Done ==
  /\ OnlyWriting
  /\ UNCHANGED vars

Next ==
  \/ TapSend
  \/ StartRecording
  \/ StartEdit
  \/ StartReacting
  \/ FileReturns
  \/ EndRecording
  \/ CancelEdit
  \/ CloseReactionPicker
  \/ Done

Spec == Init /\ [][Next]_vars

CaptionAndQuoteBack == captionInInput /\ (hasQuote => action = "quote")

\* After a file that was never saved comes back while you record audio, its caption and quote are in the composer once the recording ends.
RecordingKeepsCaptionAndQuote ==
  OnlyWriting /\ recordingAtReturn => CaptionAndQuoteBack

\* After a file that was never saved comes back while you edit a Message, its caption and quote are in the composer once you cancel the edit.
EditKeepsCaptionAndQuote ==
  OnlyWriting /\ actionAtReturn = "edit" => CaptionAndQuoteBack

\* After a file that was never saved comes back while the reaction picker is open, its caption and quote are in the composer once the picker closes.
ReactionPickerKeepsCaptionAndQuote ==
  OnlyWriting /\ actionAtReturn = "react" => CaptionAndQuoteBack
====
