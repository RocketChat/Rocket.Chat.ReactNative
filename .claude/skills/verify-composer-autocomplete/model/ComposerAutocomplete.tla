---- MODULE ComposerAutocomplete ----
EXTENDS Integers, Sequences

Platforms == {"ios", "android"}
Picked == ":tropical_fish: "
Texts == {"", "hi", ":tro", ":trop", ":trop ", Picked}
NoTimer == -1

TextLength(t) ==
  CASE t = "" -> 0
    [] t = "hi" -> 2
    [] t = ":tro" -> 4
    [] t = ":trop" -> 5
    [] t = ":trop " -> 6
    [] t = Picked -> 16

\* What you can type next, with the cursor at the end of the text.
Typed(t) ==
  CASE t = "" -> {"hi", ":tro"}
    [] t = "hi" -> {""}
    [] t = ":tro" -> {":trop", ""}
    [] t = ":trop" -> {":trop ", ""}
    [] t = ":trop " -> {""}
    [] t = Picked -> {""}

\* getAutocompleteTrigger, app/containers/MessageComposer/helpers/getAutocompleteTrigger.ts:13-30:
\* the word before the cursor starts with ":" ("" before cursor 0, and the text after a space ends the word).
Trigger(t, cursor) == t \in {":tro", ":trop"} /\ cursor > 0

\* disablesKeyboardCorrections, app/containers/MessageComposer/helpers/getAutocompleteTrigger.ts:41-53 (no "/" text in this model)
DisablesKeyboardCorrections(t, cursor) == Trigger(t, cursor)

\* setInput lets a pending debouncedOnChangeText run: nothing in setInput cancels it.
SetInputCancelsDebounce == FALSE

ChangeEvent(t) == [kind |-> "change", text |-> t, cursor |-> 0]
SelectionEvent(c) == [kind |-> "selection", text |-> "", cursor |-> c]

\* Text set from JS: iOS sends no event (RCTTextInputComponentView.mm:364-366, 498, 517, 613 notifyDelegate:NO);
\* Android sends onSelectionChange when the cursor moves (ReactEditText.kt:501-510 has no isSettingTextFromJS guard).
JsSelectionEvents(oldCursor, newCursor) ==
  IF platform = "android" /\ oldCursor # newCursor THEN <<SelectionEvent(newCursor)>> ELSE <<>>

VARIABLES
  platform,
  keyboardOff,
  nativeText,
  nativeCursor,
  events,
  rawText,
  selectionRef,
  typingWord,
  list,
  debounce,
  selectionTimer,
  stopFrame,
  appSetText,
  cursorMoved

vars == <<platform, keyboardOff, nativeText, nativeCursor, events, rawText, selectionRef, typingWord, list,
          debounce, selectionTimer, stopFrame, appSetText, cursorMoved>>

\* keyboardCorrectionsOff, ComposerInput.tsx:73, sets autoCorrect, autoCapitalize and autoComplete (ComposerInput.tsx:394-396):
\* iOS follows typingAutocompleteWord; Android follows the open suggestion list (autocompleteType, ComposerInput.tsx:63).
KeyboardCorrectionsOff(typing, listState) == IF platform = "ios" THEN typing ELSE listState = "open"

\* No user action and no new keystroke while the events of the last one are on their way, or while
\* setInput's 50 ms timer or the pick's animation frame is pending. Assumption of the model, not a guard of the code.
Quiet == events = <<>> /\ selectionTimer = NoTimer /\ ~stopFrame

Settled == Quiet /\ debounce = "idle"

Init ==
  /\ platform \in Platforms
  /\ nativeText = ""
  /\ nativeCursor = 0
  /\ events = <<>>
  /\ rawText = ""
  /\ selectionRef = 0
  /\ typingWord = FALSE
  /\ list = "closed"
  /\ keyboardOff = FALSE
  /\ debounce = "idle"
  /\ selectionTimer = NoTimer
  /\ stopFrame = FALSE
  /\ appSetText = FALSE
  /\ cursorMoved = FALSE

\* You type at the end of the text. The keyboard sends onChangeText and onSelectionChange, in either order.
Type(t) ==
  /\ Quiet
  /\ nativeCursor = TextLength(nativeText)
  /\ t \in Typed(nativeText)
  /\ nativeText' = t
  /\ nativeCursor' = TextLength(t)
  /\ events' \in {<<ChangeEvent(t), SelectionEvent(TextLength(t))>>, <<SelectionEvent(TextLength(t)), ChangeEvent(t)>>}
  /\ appSetText' = FALSE
  /\ cursorMoved' = FALSE
  /\ UNCHANGED <<platform, rawText, selectionRef, typingWord, list, debounce, selectionTimer, stopFrame>>
  /\ keyboardOff' = KeyboardCorrectionsOff(typingWord', list')

\* You tap inside the text to move the cursor.
MoveCursor(c) ==
  /\ Quiet
  /\ nativeText # ""
  /\ c \in {0, TextLength(nativeText)}
  /\ c # nativeCursor
  /\ nativeCursor' = c
  /\ events' = <<SelectionEvent(c)>>
  /\ cursorMoved' = TRUE
  /\ UNCHANGED <<platform, nativeText, rawText, selectionRef, typingWord, list, debounce, selectionTimer, stopFrame, appSetText>>
  /\ keyboardOff' = KeyboardCorrectionsOff(typingWord', list')

\* onChangeText, ComposerInput.tsx:179-185, with syncTextState at ComposerInput.tsx:93-103
DeliverChange ==
  /\ events # <<>>
  /\ Head(events).kind = "change"
  /\ debounce' = Head(events).text                                            \* ComposerInput.tsx:180
  /\ rawText' = Head(events).text                                             \* ComposerInput.tsx:99
  /\ typingWord' = DisablesKeyboardCorrections(Head(events).text, selectionRef) \* ComposerInput.tsx:100, 184
  /\ events' = Tail(events)
  /\ UNCHANGED <<platform, nativeText, nativeCursor, selectionRef, list, selectionTimer, stopFrame, appSetText, cursorMoved>>
  /\ keyboardOff' = KeyboardCorrectionsOff(typingWord', list')

\* onSelectionChange, ComposerInput.tsx:187-190
DeliverSelection ==
  /\ events # <<>>
  /\ Head(events).kind = "selection"
  /\ selectionRef' = Head(events).cursor                                      \* ComposerInput.tsx:188
  /\ typingWord' = DisablesKeyboardCorrections(rawText, Head(events).cursor)  \* ComposerInput.tsx:189
  /\ events' = Tail(events)
  /\ UNCHANGED <<platform, nativeText, nativeCursor, rawText, list, debounce, selectionTimer, stopFrame, appSetText, cursorMoved>>
  /\ keyboardOff' = KeyboardCorrectionsOff(typingWord', list')

\* debouncedOnChangeText, ComposerInput.tsx:147-177: the text from the last onChangeText, the cursor read when it runs.
\* The native events of a keystroke reach JS before the 500 ms debounce runs (assumption, no citation).
DebounceFires ==
  /\ debounce # "idle"
  /\ events = <<>>
  /\ list' = IF debounce = "" THEN "closed"                                   \* ComposerInput.tsx:150-152
             ELSE IF Trigger(debounce, selectionRef) THEN "open"              \* ComposerInput.tsx:154, 176
             ELSE "closed"                                                    \* ComposerInput.tsx:155-157
  /\ debounce' = "idle"
  /\ UNCHANGED <<platform, nativeText, nativeCursor, events, rawText, selectionRef, typingWord, selectionTimer, stopFrame, appSetText, cursorMoved>>
  /\ keyboardOff' = KeyboardCorrectionsOff(typingWord', list')

\* onAutocompleteItemSelected, ComposerInput.tsx:241-278: setInput(newText, newCursor), then stopAutocomplete in an animation frame.
\* setNativeProps leaves the native cursor where the platform puts it; the 50 ms timer moves it to newCursor.
PickSuggestion ==
  /\ Quiet
  /\ list = "open"
  /\ \E c \in {0, TextLength(Picked)} :
       /\ nativeCursor' = c
       /\ events' = JsSelectionEvents(nativeCursor, c)
  /\ nativeText' = Picked                                                     \* ComposerInput.tsx:112
  /\ rawText' = Picked                                                        \* ComposerInput.tsx:125
  /\ typingWord' = DisablesKeyboardCorrections(Picked, TextLength(Picked))   \* ComposerInput.tsx:125
  /\ selectionTimer' = TextLength(Picked)                                     \* ComposerInput.tsx:120-123
  /\ stopFrame' = TRUE                                                        \* ComposerInput.tsx:276-278
  /\ debounce' = IF SetInputCancelsDebounce THEN "idle" ELSE debounce
  /\ appSetText' = TRUE
  /\ UNCHANGED <<platform, selectionRef, list, cursorMoved>>
  /\ keyboardOff' = KeyboardCorrectionsOff(typingWord', list')

\* setInput's timer, ComposerInput.tsx:120-123: setSelection, then selectionRef.
SelectionTimerFires ==
  /\ selectionTimer # NoTimer
  /\ nativeCursor' = selectionTimer
  /\ events' = events \o JsSelectionEvents(nativeCursor, selectionTimer)
  /\ selectionRef' = selectionTimer
  /\ selectionTimer' = NoTimer
  /\ UNCHANGED <<platform, nativeText, rawText, typingWord, list, debounce, stopFrame, appSetText, cursorMoved>>
  /\ keyboardOff' = KeyboardCorrectionsOff(typingWord', list')

\* requestAnimationFrame(stopAutocomplete), ComposerInput.tsx:276-278
StopFrameRuns ==
  /\ stopFrame
  /\ list' = "closed"
  /\ stopFrame' = FALSE
  /\ UNCHANGED <<platform, nativeText, nativeCursor, events, rawText, selectionRef, typingWord, debounce, selectionTimer, appSetText, cursorMoved>>
  /\ keyboardOff' = KeyboardCorrectionsOff(typingWord', list')

\* You tap Send: MessageComposer.tsx:116 closes the list, then getTextAndClear (ComposerInput.tsx:367-371)
\* calls setInput('') with no selection: selectionRef keeps the old cursor.
Send ==
  /\ Quiet
  /\ nativeText # ""
  /\ list' = "closed"                                                         \* MessageComposer.tsx:116
  /\ nativeText' = ""                                                         \* ComposerInput.tsx:114
  /\ nativeCursor' = 0
  /\ events' = JsSelectionEvents(nativeCursor, 0) \o JsSelectionEvents(0, 1) \o JsSelectionEvents(1, 0) \* ComposerInput.tsx:46-49, 115
  /\ rawText' = ""                                                            \* ComposerInput.tsx:125
  /\ typingWord' = DisablesKeyboardCorrections("", 0)                        \* ComposerInput.tsx:94, 125
  /\ debounce' = IF SetInputCancelsDebounce THEN "idle" ELSE debounce
  /\ appSetText' = TRUE
  /\ UNCHANGED <<platform, selectionRef, selectionTimer, stopFrame, cursorMoved>>
  /\ keyboardOff' = KeyboardCorrectionsOff(typingWord', list')

Next ==
  \/ \E t \in Texts : Type(t)
  \/ \E c \in {0, 2, 4, 5, 6, 16} : MoveCursor(c)
  \/ DeliverChange
  \/ DeliverSelection
  \/ DebounceFires
  \/ PickSuggestion
  \/ SelectionTimerFires
  \/ StopFrameRuns
  \/ Send

Spec == Init /\ [][Next]_vars

\* On iOS, once everything settles, keyboard corrections are off exactly while the word at the cursor starts an autocomplete trigger.
KeyboardFollowsCursorWord == Settled /\ platform = "ios" => keyboardOff = DisablesKeyboardCorrections(nativeText, nativeCursor)

\* On Android, keyboard corrections are off exactly while the suggestion list is open: typing never switches them by itself.
KeyboardFollowsList == platform = "android" => keyboardOff = (list = "open")

\* After you pick a suggestion or tap Send, the suggestion list stays closed until you type again.
AppTextClosesList == Settled /\ appSetText => list = "closed"

\* Once typing settles, the suggestion list is open exactly while the word at the cursor starts an autocomplete trigger.
ListFollowsTyping == Settled /\ ~appSetText /\ ~cursorMoved => ((list = "open") = Trigger(nativeText, nativeCursor))
====
