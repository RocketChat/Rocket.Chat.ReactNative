---
name: verify-composer-autocomplete
description: Model-checks the message composer's autocomplete (the suggestion list for @, #, :, ! and / words) and the keyboard-corrections switch in ComposerInput (iOS: the word at the cursor; Android: the open list) over every order of typing, the keyboard's onChangeText and onSelectionChange events (either order, iOS and Android), the 500 ms debouncedOnChangeText, moving the cursor, picking a suggestion (setInput, its 50 ms selection timer and the stopAutocomplete animation frame) and tapping Send (getTextAndClear); checks that recorded runs of the real ComposerInput follow the model; and checks every short text for where a picked mention lands. Use before merging a change to ComposerInput.tsx, getAutocompleteTrigger.ts, getMentionRegexp.ts or the Send path in MessageComposer.tsx, or when the suggestion list opens on an empty composer, reopens after a pick, iOS autocorrects a :word or @word, Android switches corrections while you type, or a picked mention lands in the wrong place.
metadata:
  covers:
    - app/containers/MessageComposer/components/ComposerInput.tsx
    - app/containers/MessageComposer/helpers/getAutocompleteTrigger.ts
    - app/containers/MessageComposer/helpers/getMentionRegexp.ts
    - app/containers/MessageComposer/MessageComposer.tsx
  check: $SKILL_DIR/check.sh
---

# Verify composer autocomplete

Three checks, run by one script:

- **Model check.** `model/ComposerAutocomplete.tla` is a TLA+ model of `ComposerInput`, checked by everystate (a TLA+ model checker that needs no Java) over every order of its events. It holds the text and cursor the keyboard shows, the queue of native events on their way to JS, the refs `rawTextRef` and `selectionRef`, the `typingAutocompleteWord` state (`typingWord`), the keyboard-corrections flag the TextInput gets (`keyboardOff`, from `keyboardCorrectionsOff`: `typingWord` on iOS, the open list on Android), whether the suggestion list is open, the text waiting in `debouncedOnChangeText`, setInput's 50 ms selection timer, and the `stopAutocomplete` animation frame of a pick.
- **Conformance.** `harness/composerAutocomplete.verify.tsx` is a Jest test. It drives the real `ComposerInput` through eight runs, on the platform each run names (it mocks `isIOS` in `~/lib/methods/helpers/deviceInfo` with a live getter). The test plays the native side: it mocks the TextInput's `setNativeProps`, `clear` and `setSelection`, and fires `onChangeText` and `onSelectionChange` the way each platform does. It records one JSON line per model step, and `everystate conform` checks that each run is a behavior of the model. When the code and the model disagree, a run stops conforming.
- **Mention insertion.** The same harness picks an `@` suggestion for every text of up to 5 letters from `' '`, `'a'` and `'@'`, at every cursor where `getAutocompleteTrigger` finds an `@` word (547 picks). It checks that the text `setInput` writes equals the text before the word, the mention, a space and the rest of the message, ignoring whitespace at the ends of the message (Send trims it). The wrong picks must equal, input by input and result by result, the recorded list in `harness/native2143Failures.json`.

The model's texts are `""`, `"hi"`, `":tro"`, `":trop"`, `":trop "` the picked `":tropical_fish: "` and `":tropical_fish: :"`, a `:` typed after the pick. A cursor is an offset into the text, so a `selectionRef` left from a longer text behaves as it does in the code: `getWordBeforeCursor` slices the whole text.

## Rules

| Rule                        | Plain sentence                                                                                                                                                                  | Harm when broken                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `KeyboardFollowsCursorWord` | On iOS, once everything settles, keyboard corrections are off exactly while the word at the cursor starts an autocomplete trigger (`disablesKeyboardCorrections`).              | iOS autocorrects `:tro` to `to` or `@dieg` to `die` as you type, or corrections stay off for ordinary words. |
| `KeyboardFollowsList`       | On Android, keyboard corrections are off exactly while the suggestion list is open, in every state: a keystroke alone never switches them.                                      | Gboard drops keys when the input type changes on a keystroke, or corrections stay off with no list.          |
| `ListFollowsTyping`         | Once typing settles, the suggestion list is open exactly while the word at the cursor starts a trigger. Not checked after a pick, a Send or a cursor move until you type again. | The list misses a trigger word, or stays up after a space.                                                   |
| `AppTextClosesList`         | After you pick a suggestion or tap Send, the list stays closed until you type again.                                                                                            | **Broken today** (see Known findings).                                                                       |

"Settles" means: no native event is on its way, no debounce, timer or frame is pending.

## Known findings

The check passes while these stay exactly as recorded. When one changes, the check fails and says so.

1. **`AppTextClosesList` breaks: a pending debounce reopens the list.** `setInput` never cancels `debouncedOnChangeText`. The debounce later runs with the text from the last keystroke and the current `selectionRef`. develop has the same code. Shortest path from the model (iOS):
   1. you type `:tro`;
   2. the keyboard reports the text, then the cursor;
   3. you tap Send within 500 ms (`MessageComposer.tsx` closes the list, `getTextAndClear` calls `setInput('')` with no selection, so `selectionRef` stays at 4);
   4. the debounce runs with `":tro"` and cursor 4: the emoji list opens over the empty composer.

   A pick within 500 ms of the last letter does the same on both platforms: type `:tro`, the list opens, type `p`, pick `:tropical_fish:`, the frame closes the list, then the debounce runs with `":trop"` and the list reopens for `trop`. On Android, Send clears `selectionRef` through a selection event, so only the pick path is open there. Both replay against the real code as the runs `send-before-debounce` and `pick-before-debounce`. The check's `fix variant` line shows that cancelling the debounce in `setInput` (`SetInputCancelsDebounce == TRUE`) makes every rule hold.

2. **NATIVE-2143: a pick after leading whitespace corrupts the message.** `onAutocompleteItemSelected` slices the trimmed `textRef` with the raw `selectionRef` offsets. 84 of the 547 picks keep the message wrong, all with leading whitespace. First counterexample: text `" @a"`, cursor 2, gives `"@bo "` instead of `" @bo a"`. https://rocketchat.atlassian.net/browse/NATIVE-2143 A fix to `onAutocompleteItemSelected` that changes any of these results fails the harness: confirm the new results in the code, then rewrite `native2143Failures.json` (`[]` once all 84 are fixed).

## When to run it

Run it when a diff touches a file in `metadata.covers`, changes how `useDebouncedCallback` (use-debounce) runs or cancels, bumps `react-native` (the native TextInput event rules are anchored), or adds another `setInput` caller that should close the list. Look functions up by name, because line numbers move.

## Run

From the repo root:

```sh
.claude/skills/verify-composer-autocomplete/check.sh
```

or `verify-gate run verify-composer-autocomplete`, which runs the same script and records the pass. It runs `everystate@0.4.6` through `pnpm dlx` and the harness through `pnpm jest`. It needs `node_modules` installed and GNU `timeout` (or `gtimeout`). It stops at 60 seconds and exits non-zero, because an unfinished check certifies nothing. At the sync commit it took about 5 seconds wall clock on a warm Jest cache (11 seconds cold at the previous sync). The model has 1,752 distinct states (819 for the fix variant). It runs the model checks, the mutants and the harness in parallel, each model check with `-workers auto`. It exits 0 only when every line is `PASS`, `KNOWN`, `CAUGHT` or `CONFORMS`. Its lines:

- `DRIFT`: a line the model mirrors (the `ANCHORS` in `check.sh`) is gone or moved. The script also checks that React Native's iOS TextInput still sends no event for text set from JS (two `_comingFromJS = YES`, two `if (_comingFromJS) {`), that Android's `onSelectionChanged` still has no `isSettingTextFromJS` guard, and that `ComposerInput.tsx` does not cancel or flush the debounce. A `DRIFT` means: read the change, mirror it in the model if it changes behavior, then update the anchor.
- `PASS current code`: the model has no violation of the three holding rules. This line is about the model only. A change to the real code shows up as `DRIFT` or as a run that does not conform.
- `KNOWN`: a known finding is still there, unchanged. `FIXED?` means `AppTextClosesList` now holds: confirm the fix in the code, then move the rule into `HOLDING_RULES` and drop it from Known findings. `CHANGED` means it breaks by another shortest path: read it with `/statechart`. A harness failure on the NATIVE-2143 test means the wrong picks no longer equal `harness/native2143Failures.json`: a pick was fixed (fully or partly), a wrong pick now gives another wrong result, or a new pick fails. Read the diff Jest prints. Remove a pick from the list only once the code gives the right message for it. A new failing pick or a different wrong result is a bug in the change: fix the code, never add it to the list.
- `PASS fix variant`: with `setInput` cancelling the debounce, every rule holds.
- `CAUGHT mutant …`: each mutant is the model with one change that its rule must catch. `MISSED` means a rule stopped guarding what it claims. `STALE` means a mutated text is gone from the model: update the mutant text in `check.sh`. `DEADLOCK` means the mutant stopped before its rule could break.
- `CONFORMS <run>`: the recorded run of the real `ComposerInput` is a behavior of the model, and the holding rules hold along it. `FAIL conformance <run>` names the `.out` file. It gives the first observation that no model step can explain.

Mutants:

- `selection-skips-keyboard` (`KeyboardFollowsCursorWord`): `onSelectionChange` stops calling `syncKeyboardCorrections`. Type `:tro` with the text reported first: the stale cursor leaves corrections on.
- `set-input-skips-keyboard` (`KeyboardFollowsCursorWord`): Send does not recompute the switch, so corrections stay off on the empty composer after `:tro`.
- `selection-timer-skips-keyboard` (`KeyboardFollowsCursorWord`): the 50 ms timer moves the cursor without recomputing the switch. Pick, type `:` before the timer runs: corrections stay off after the cursor moves back before the `:`.
- `android-follows-cursor-word` (`KeyboardFollowsList`): Android follows `typingAutocompleteWord` as iOS does. Type `:tro`: corrections switch off when the keyboard reports the cursor, while the list is still closed.
- `debounce-keeps-list` (`ListFollowsTyping`): the debounce leaves the list open when the word is no trigger.
- `debounce-not-restarted` (`ListFollowsTyping`): a keystroke does not restart a pending debounce, so it runs with an older text.
- `pick-keeps-list` (`AppTextClosesList`, on the fix variant): a pick without the `stopAutocomplete` frame.

Recorded runs (one `it` each in the harness; the trace files go to the `conformance/` folder of the tool output):

- `type-and-pick`: type `:tro`, the list opens, pick, the list closes.
- `selection-first`: the keyboard reports the cursor before the text; a space after `:trop` closes the list.
- `move-cursor`: moving the cursor out of `:tro` and back switches corrections on and off.
- `send-before-debounce`: Known finding 1, the Send path. Asserts that the list ends open.
- `pick-before-debounce`: Known finding 1, the pick path. Asserts that the list ends open.
- `type-before-selection-timer`: a `:` typed after a pick, before the 50 ms timer. The timer moves the cursor back before it, and corrections come back on.
- `android-type`: on Android, corrections switch off when the debounce opens the list for `:tro` and back on when it closes the list after `:trop `, not on the keystrokes.
- `android-pick`: on Android, text set from JS sends selection events (`allowGrowingFromEmptyText` sends two more after Send).

## Reading a result

Read every model result with `/statechart`, on a copy of `model/ComposerAutocomplete.tla`, its `.cfg` and `model/ComposerAutocomplete.view.ts` in `.scratch/` or a `mktemp -d`. For each broken rule it gives the shortest path as numbered steps in this model's words: "you type a letter", "the keyboard reports the text", "the keyboard reports the cursor", "the 500 ms debounce runs", "you pick a suggestion", "the next frame closes the list", "the 50 ms timer moves the cursor", "you move the cursor", "you tap Send". To see one platform only, change `platform \in Platforms` to `platform = "ios"` in the copy. To see the pick path of Known finding 1 without the shorter Send path, delete the `\/ Send` line from `Next` in the copy.

Then replay the path against the real code: add a run to the harness that takes the same steps through `recordedComposer` (each method is one model action), or a test in `app/containers/MessageComposer/components/__tests__/ComposerInput.test.tsx` (run with `pnpm test app/containers/MessageComposer/components/__tests__/ComposerInput.test.tsx`).

- If the path replays, the bug is in the code: report it, fix it when asked, mirror the fix in the model, and rerun.
- If a step cannot happen in the code, the model is wrong: fix it to match the code and rerun.
- Never weaken a rule to make it pass.

For a run that does not conform, read its `.out` file. Then decide against the code which side is wrong:

- the recording: the harness observes a variable wrongly, or plays a native event the platform never sends;
- the model: a step of the code that the model does not have (this is how `allowGrowingFromEmptyText`'s two Android events were found);
- the code: a behavior change that breaks a rule.

## Changing the verified code on purpose

Mirror the change in the model. Each action is named after the code it mirrors, and each guard carries its `file:line`:

- `Type`, `MoveCursor` (the keyboard; both queue native events);
- `DeliverChange` (`onChangeText` with `syncTextState`), `DeliverSelection` (`onSelectionChange`);
- `DebounceFires` (`debouncedOnChangeText`, with `Trigger` for `getAutocompleteTrigger`);
- `PickSuggestion`, `SelectionTimerFires`, `StopFrameRuns` (`onAutocompleteItemSelected`, `setInput` and its `setTimeout`, the `requestAnimationFrame(stopAutocomplete)`);
- `Send` (`MessageComposer.tsx`'s `setAutocompleteParams` close, then `getTextAndClear`);
- `KeyboardCorrectionsOff` (which state the TextInput's corrections props follow on each platform; every action recomputes `keyboardOff` from it as its last conjunct, as render does);
- `JsSelectionEvents` (which events the platform sends for text and cursor set from JS);
- `SetInputCancelsDebounce` (whether `setInput` drops a pending debounce).

Then:

1. Update the `file:line` comments in the model.
2. Update the `ANCHORS` in `check.sh` to the new text.
3. Update any mutant whose text moved.
4. If the change adds a path that sets composer text (another `setInput` caller, a toolbar action), add a recorded run to the harness.

## Scope and assumptions

- Bounds: the seven texts above, one platform per run (both are checked), cursors at 0 or the end of the text, and every order of the events. Typing happens with the cursor at the end of the text. A pass covers this model, not longer texts or other triggers.
- `Trigger` covers `:` words. `@`, `#` and `!` words take the same path through `getAutocompleteTrigger`, which the helper's unit tests cover. The `/` command rules (`/preview` lookup, corrections back after the command name) are not modeled.
- Assumptions with no citation: no pick or Send while the native events of the last keystroke, the 50 ms timer or the pick's frame are pending; a keystroke may come while the timer is pending, but not while the other two are, and its native events reach JS before the timer runs; the native events of a keystroke reach JS before the 500 ms debounce runs; on both platforms the keyboard may report text and cursor in either order (Fabric on iOS sends the text first, so the model is a superset there); where `setNativeProps` leaves the native cursor (the model allows the start or the end).
- The keyboard rules stop at the `autoCorrect`, `autoCapitalize` and `autoComplete` props of the TextInput. `ios/FocusedTextInputTraits.swift` makes the focused iOS keyboard apply them, and nothing here checks it. Check it on a device: typing `teh :trop teh ` must give `The :trop the `.
- Where the toolbar mention button puts the `@`, the space before it and the cursor is covered only by `ComposerInput.test.tsx` and `MessageComposer.test.tsx`.
- `focused` stays true: blur, the iOS back-swipe guard, and external keyboards are not modeled. Neither are drafts, edit and quote actions, `toolbarMention`, `addMarkdown`, and canned responses.
- Conformance plays the native side in Jest. It shows that the JS code follows the model given those native events, not that a device sends them. The `DRIFT` lines watch the React Native sources those events come from.
- The insertion check covers texts of up to 5 letters over `' '`, `'a'`, `'@'`, and only `@` picks.

## Coverage record

| Code (look up by name)                                                                                                                  | Model                                                                       | Harness                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `ComposerInput.tsx`: `syncKeyboardCorrections`, `syncTextState`, `rawTextRef`, `typingAutocompleteWord`                                 | `DeliverChange`, `DeliverSelection`, `PickSuggestion`, `Send`, `typingWord` | through `keyboardOff` on iOS runs                                   |
| `ComposerInput.tsx`: `keyboardCorrectionsOff` (`isIOS`, `autocompleteType`) and the `autoCorrect`/`autoCapitalize`/`autoComplete` props | `KeyboardCorrectionsOff`, `keyboardOff`                                     | `keyboardOff` from `autoCorrect`, every run; `isIOS` mocked per run |
| `ComposerInput.tsx`: `onChangeText`, `onSelectionChange`, `selectionRef`                                                                | `DeliverChange`, `DeliverSelection`                                         | `fireEvent.changeText`, `selectionChange`, `getSelection()`         |
| `ComposerInput.tsx`: `debouncedOnChangeText` (use-debounce `useDebouncedCallback`, `textInputDebounceTime`)                             | `DebounceFires`, `debounce`                                                 | `jest.advanceTimersByTime(500)`                                     |
| `ComposerInput.tsx`: `setInput`, `allowGrowingFromEmptyText`, `getTextAndClear`                                                         | `PickSuggestion`, `SelectionTimerFires`, `Send`, `SetInputCancelsDebounce`  | mocked `setNativeProps`, `clear`, `setSelection`                    |
| `ComposerInput.tsx`: `onAutocompleteItemSelected` (insertion and `requestAnimationFrame(stopAutocomplete)`)                             | `PickSuggestion`, `StopFrameRuns`                                           | `pick()`; the insertion check                                       |
| `helpers/getAutocompleteTrigger.ts`: `getAutocompleteTrigger`, `disablesKeyboardCorrections`                                            | `Trigger`, `DisablesKeyboardCorrections`                                    | through the real component; the insertion check's case filter       |
| `helpers/getMentionRegexp.ts`: `getMentionRegexp`                                                                                       | not modeled                                                                 | the insertion check's expected text                                 |
| `MessageComposer.tsx`: the send handler (`setAutocompleteParams` close, then `getTextAndClear`)                                         | `Send`                                                                      | `send()`                                                            |
| `react-native` `RCTTextInputComponentView.mm` (`_comingFromJS`, `notifyDelegate:NO`), `ReactEditText.kt` (`onSelectionChanged`)         | `JsSelectionEvents`                                                         | the fake native side of `recordedComposer`                          |

Sync commit: `9fc0060355`. Move the sync commit forward only after you confirm, by reading the covered code at the new commit, that the model still describes it and `check.sh` passes there.
