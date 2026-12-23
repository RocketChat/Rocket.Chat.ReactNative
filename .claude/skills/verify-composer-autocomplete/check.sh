#!/usr/bin/env bash
set -uo pipefail

DEADLINE_SECONDS="${DEADLINE_SECONDS:-60}"
if [ -z "${VERIFY_UNDER_DEADLINE:-}" ]; then
	TIMEOUT_BIN="$(command -v timeout || command -v gtimeout || true)"
	if [ -z "$TIMEOUT_BIN" ]; then
		echo "ERROR   no timeout command (GNU coreutils) to stop the check at ${DEADLINE_SECONDS}s"
		exit 2
	fi
	VERIFY_UNDER_DEADLINE=1 "$TIMEOUT_BIN" "$DEADLINE_SECONDS" "$0" "$@"
	code=$?
	if [ $code -eq 124 ]; then
		echo "TIMEOUT the check ran past ${DEADLINE_SECONDS}s and certifies nothing"
	fi
	exit $code
fi

EVERYSTATE="everystate@0.4.6"
SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
STATUS=0
MODEL="ComposerAutocomplete"
HOLDING_RULES="KeyboardFollowsCursorWord KeyboardFollowsList ListFollowsTyping"
KNOWN_RULE="AppTextClosesList"
ALL_RULES="$HOLDING_RULES $KNOWN_RULE"
TRACES="type-and-pick selection-first move-cursor send-before-debounce pick-before-debounce type-before-selection-timer android-type android-pick"
COMPOSER_INPUT="app/containers/MessageComposer/components/ComposerInput.tsx"
TRIGGER="app/containers/MessageComposer/helpers/getAutocompleteTrigger.ts"

echo "Tool output: $WORK"

ANCHORS=(
	"$TRIGGER|const words = text.slice(0, cursor).split(/\s+/);"
	"$TRIGGER|if (prefix === '#' || prefix === '@' || prefix === ':') {"
	"$TRIGGER|if (trigger?.type !== '/') {"
	"$COMPOSER_INPUT|setTypingAutocompleteWord(disablesKeyboardCorrections(text, selection, { roomType: t, sharing }));"
	"$COMPOSER_INPUT|(text: string, selection: IInputSelection = { start: text.length, end: text.length }) => {"
	"$COMPOSER_INPUT|rawTextRef.current = text;"
	"$COMPOSER_INPUT|syncKeyboardCorrections(text, selection);"
	"$COMPOSER_INPUT|inputRef.current?.setNativeProps?.({ text });"
	"$COMPOSER_INPUT|inputRef.current?.setSelection?.(selection.start, selection.end);"
	"$COMPOSER_INPUT|selectionRef.current = selection;"
	"$COMPOSER_INPUT|syncKeyboardCorrections(rawTextRef.current, selection);"
	"$COMPOSER_INPUT|syncTextState(text, selection);"
	"$COMPOSER_INPUT|const debouncedOnChangeText = useDebouncedCallback(async (text: string) => {"
	"$COMPOSER_INPUT|if (isTextEmpty || !focused) {"
	"$COMPOSER_INPUT|const trigger = getAutocompleteTrigger(text, selectionRef.current, { roomType: t, sharing });"
	"$COMPOSER_INPUT|setAutocompleteParams(trigger);"
	"$COMPOSER_INPUT|debouncedOnChangeText(text);"
	"$COMPOSER_INPUT|syncTextState(text, selectionRef.current);"
	"$COMPOSER_INPUT|selectionRef.current = e.nativeEvent.selection;"
	"$COMPOSER_INPUT|syncKeyboardCorrections(rawTextRef.current, e.nativeEvent.selection);"
	"$COMPOSER_INPUT|setInput(newText, { start: newCursor, end: newCursor });"
	"$COMPOSER_INPUT|setInput('', undefined, true);"
	"$COMPOSER_INPUT|const keyboardCorrectionsOff = isIOS ? typingAutocompleteWord : !!autocompleteType;"
	"$COMPOSER_INPUT|const autocompleteType = useAutocompleteParams()?.type;"
	"$COMPOSER_INPUT|autoComplete={keyboardCorrectionsOff ? 'off' : undefined}"
	"$COMPOSER_INPUT|autoCorrect={keyboardCorrectionsOff ? false : undefined}"
	"$COMPOSER_INPUT|autoCapitalize={keyboardCorrectionsOff ? 'none' : undefined}"
	"app/containers/MessageComposer/MessageComposer.tsx|setAutocompleteParams({ text: '', type: null, params: '' });"
	"app/containers/MessageComposer/MessageComposer.tsx|const textFromInput = composerInputComponentRef.current.getTextAndClear();"
	"node_modules/react-native/React/Fabric/Mounting/ComponentViews/TextInput/RCTTextInputComponentView.mm|[_backedTextInputView setSelectedTextRange:range notifyDelegate:NO];"
	"node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/views/textinput/ReactEditText.kt|override fun onSelectionChanged(selStart: Int, selEnd: Int) {"
)

for anchor in "${ANCHORS[@]}"; do
	file="${anchor%%|*}"
	text="${anchor#*|}"
	if [ ! -f "$REPO_ROOT/$file" ] || ! grep -qF -- "$text" "$REPO_ROOT/$file"; then
		echo "DRIFT   $file no longer has: $text"
		STATUS=1
	fi
done

if [ "$(grep -c "_comingFromJS = YES" "$REPO_ROOT/node_modules/react-native/React/Fabric/Mounting/ComponentViews/TextInput/RCTTextInputComponentView.mm" 2>/dev/null)" != 2 ] ||
	[ "$(grep -c "if (_comingFromJS) {" "$REPO_ROOT/node_modules/react-native/React/Fabric/Mounting/ComponentViews/TextInput/RCTTextInputComponentView.mm" 2>/dev/null)" != 2 ]; then
	echo "DRIFT   react-native iOS TextInput: text set from JS may now send onChangeText or onSelectionChange"
	STATUS=1
fi

if grep -A6 -F "override fun onSelectionChanged(selStart: Int, selEnd: Int) {" "$REPO_ROOT/node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/views/textinput/ReactEditText.kt" 2>/dev/null | grep -qF "isSettingTextFromJS"; then
	echo "DRIFT   react-native Android TextInput: onSelectionChange now skips text set from JS"
	STATUS=1
fi

if grep -qE "debouncedOnChangeText\.(cancel|flush)" "$REPO_ROOT/$COMPOSER_INPUT"; then
	echo "DRIFT   $COMPOSER_INPUT now cancels or flushes the debounce: mirror it in SetInputCancelsDebounce and update the known finding"
	STATUS=1
fi

everystate() {
	pnpm -s dlx "$EVERYSTATE" "$@"
}

variant() {
	local run="$1" rules="$2"
	shift 2
	local dir="$WORK/$run"
	mkdir -p "$dir"
	python3 - "$SKILL_DIR/model/$MODEL.tla" "$dir/$MODEL.tla" "$@" <<'PY' || return 3
import sys
source, target = sys.argv[1:3]
edits = sys.argv[3:]
text = open(source).read()
for find, replace in zip(edits[0::2], edits[1::2]):
    if find not in text:
        sys.exit(1)
    text = text.replace(find, replace, 1)
open(target, "w").write(text)
PY
	printf 'SPECIFICATION Spec\nINVARIANTS %s\n' "$rules" >"$dir/$MODEL.cfg"
	(cd "$dir" && everystate -json -workers auto "$MODEL.tla" >checker.out 2>&1)
	local code=$?
	local result
	result="$(tail -1 "$dir/checker.out")"
	case $code in
		0) echo "holds $(node -e 'console.log(JSON.parse(process.argv[1]).distinct)' "$result")" ;;
		11) echo "deadlock" ;;
		12) echo "breaks $(node -e 'const r = JSON.parse(process.argv[1]); console.log(r.name, r.trace.map(s => s.action && s.action.split(" ")[0]).filter(Boolean).join(" > "))' "$result")" ;;
		*)
			echo "ERROR $run: the model did not check (see $dir/checker.out)" >&2
			return 2
			;;
	esac
}

current() {
	local out
	out="$(variant current "$HOLDING_RULES")" || return 1
	case $out in
		holds*) echo "PASS    current code: $HOLDING_RULES hold (${out#holds } distinct states)" ;;
		*)
			echo "FAIL    current code: $out (see $WORK/current/checker.out)"
			return 1
			;;
	esac
}

known() {
	local out
	out="$(variant known "$KNOWN_RULE")" || return 1
	case $out in
		"breaks $KNOWN_RULE Type > DeliverChange > DeliverSelection > Send > DebounceFires")
			echo "KNOWN   $KNOWN_RULE breaks: a debounce still pending after Send or a pick reopens the list"
			;;
		holds*)
			echo "FIXED?  $KNOWN_RULE now holds: confirm the fix in the code, then make it a holding rule in check.sh and SKILL.md"
			return 1
			;;
		*)
			echo "CHANGED $KNOWN_RULE: $out (expected the Send path; see $WORK/known/checker.out)"
			return 1
			;;
	esac
}

fix_variant() {
	local out
	out="$(variant fix "$ALL_RULES" "SetInputCancelsDebounce == FALSE" "SetInputCancelsDebounce == TRUE")"
	case $? in
		0) ;;
		3)
			echo "STALE   fix variant: SetInputCancelsDebounce is gone from the model"
			return 1
			;;
		*) return 1 ;;
	esac
	case $out in
		holds*) echo "PASS    fix variant (setInput cancels the debounce): every rule holds (${out#holds } distinct states)" ;;
		*)
			echo "FAIL    fix variant: $out (see $WORK/fix/checker.out)"
			return 1
			;;
	esac
}

mutant() {
	local label="$1" rule="$2"
	shift 2
	local out
	out="$(variant "mutant-$label" "$rule" "$@")"
	case $? in
		0) ;;
		3)
			echo "STALE   mutant $label: a mutated text is gone from the model"
			return 1
			;;
		*) return 1 ;;
	esac
	case $out in
		"breaks $rule"*) echo "CAUGHT  mutant $label: $rule" ;;
		deadlock)
			echo "DEADLOCK mutant $label: the checker reached a deadlock before $rule could break"
			return 1
			;;
		*)
			echo "MISSED  mutant $label: $rule still holds"
			return 1
			;;
	esac
}

conformance() {
	local dir="$WORK/conformance"
	mkdir -p "$dir"
	if ! (cd "$REPO_ROOT" && VERIFY_TRACE_DIR="$dir" pnpm -s jest -c "$SKILL_DIR/harness/jest.config.js" --ci >"$dir/jest.log" 2>&1); then
		echo "FAIL    conformance: the harness did not pass (see $dir/jest.log)"
		return 1
	fi
	local failed=0 trace picks
	picks="$(grep -o -m 1 "mention insertion: [0-9]* picks.*" "$dir/jest.log" || true)"
	if [ -n "$picks" ]; then
		echo "PASS    $picks"
	else
		echo "FAIL    mention insertion: the harness reported no picks (see $dir/jest.log)"
		failed=1
	fi
	printf 'SPECIFICATION Spec\nINVARIANTS %s\n' "$HOLDING_RULES" >"$dir/conform.cfg"
	for trace in $TRACES; do
		if [ ! -f "$dir/$trace.jsonl" ]; then
			echo "FAIL    conformance $trace: no recorded run (see $dir/jest.log)"
			failed=1
		elif (cd "$SKILL_DIR/model" && everystate conform -config "$dir/conform.cfg" -trace "$dir/$trace.jsonl" "$MODEL.tla" >"$dir/$trace.out" 2>&1); then
			echo "CONFORMS $trace"
		else
			echo "FAIL    conformance $trace: the real ComposerInput left the model (see $dir/$trace.out)"
			failed=1
		fi
	done
	return $failed
}

PIDS=()
conformance &
PIDS+=($!)
current &
PIDS+=($!)
known &
PIDS+=($!)
fix_variant &
PIDS+=($!)
mutant selection-skips-keyboard KeyboardFollowsCursorWord \
	"/\ typingWord' = DisablesKeyboardCorrections(rawText, Head(events).cursor)" "/\ typingWord' = typingWord" &
PIDS+=($!)
mutant set-input-skips-keyboard KeyboardFollowsCursorWord \
	"/\ typingWord' = DisablesKeyboardCorrections(\"\", 0)" "/\ typingWord' = typingWord" &
PIDS+=($!)
mutant selection-timer-skips-keyboard KeyboardFollowsCursorWord \
	"/\ typingWord' = DisablesKeyboardCorrections(rawText, selectionTimer)" "/\ typingWord' = typingWord" &
PIDS+=($!)
mutant android-follows-cursor-word KeyboardFollowsList \
	'IF platform = "ios" THEN typing ELSE listState = "open"' "typing" &
PIDS+=($!)
mutant debounce-keeps-list ListFollowsTyping 'ELSE "closed"                                                    \* ComposerInput.tsx:156-158' "ELSE list" &
PIDS+=($!)
mutant debounce-not-restarted ListFollowsTyping \
	"/\ debounce' = Head(events).text" "/\ debounce' = IF debounce = \"idle\" THEN Head(events).text ELSE debounce" &
PIDS+=($!)
mutant pick-keeps-list AppTextClosesList \
	"SetInputCancelsDebounce == FALSE" "SetInputCancelsDebounce == TRUE" "/\ stopFrame' = TRUE" "/\ stopFrame' = FALSE" &
PIDS+=($!)

FAILED=0
for job in "${PIDS[@]}"; do
	wait "$job" || FAILED=1
done
exit $((STATUS | FAILED))
