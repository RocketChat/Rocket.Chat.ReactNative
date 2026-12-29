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
MODEL="LoadMoreAfterClearCache"
RULES="LoaderGoneNeverWrites StoredLoaderWrittenOnce"
TRACES="page double-request reset-then-answer reset-aborts-queued other-write"

echo "Tool output: $WORK"

ANCHORS=(
	"app/lib/methods/updateMessages.ts|return db.write(async () => {"
	"app/lib/methods/updateMessages.ts|const replacedLoaderIds = new Set(update.map(message => generateLoadMoreId(message._id)));"
	"app/lib/methods/updateMessages.ts|requestedIds.push(loaderItem.id);"
	"app/lib/methods/updateMessages.ts|.query(Q.where('id', Q.oneOf(ids)))"
	"app/lib/methods/updateMessages.ts|return records.filter(record => record.subscription?.id === rid);"
	"app/lib/methods/updateMessages.ts|const requestedRecords = await fetchRoomRecords(msgCollection, rid, requestedIds);"
	"app/lib/methods/updateMessages.ts|const isLoaderGone = loaderItem && !allMessagesRecords.some(record => record.id === loaderItem.id);"
	"app/lib/methods/updateMessages.ts|if (isLoaderGone) {"
	"app/lib/methods/updateMessages.ts|allMessagesRecords.filter(record => replacedLoaderIds.has(record.id))"
	"app/lib/methods/updateMessages.ts|msgsToDelete = allMessagesRecords.filter(record => removedIds.has(record.id));"
	"app/lib/methods/updateMessages.ts|loadersToDelete.push(loaderItem.prepareDestroyPermanently());"
	"app/lib/methods/updateMessages.ts|await db.batch(allRecords);"
	"app/lib/methods/loadMessagesForRoom.ts|if (!args.loaderItem && batchesFetched === 1) {"
	"app/lib/methods/loadMessagesForRoom.ts|await updateMessages({ rid: args.rid, update: messages, loaderItem: args.loaderItem });"
	"app/lib/methods/loadNextMessages.ts|await updateMessages({ rid: args.rid, update: [], remove: [{ _id: args.loaderItem.id }] });"
	"app/lib/methods/loadNextMessages.ts|await updateMessages({ rid: args.rid, update: messages, loaderItem: args.loaderItem });"
	"app/lib/methods/getMoreMessages.ts|return loadMessagesForRoom({"
	"app/lib/methods/getMoreMessages.ts|return loadNextMessages({"
	"app/lib/methods/clearCache.ts|await db.write(() => db.unsafeResetDatabase());"
	"app/sagas/room.ts|const requestChan = yield* actionChannel<IRoomHistoryRequest>(types.ROOM.HISTORY_REQUEST);"
	"app/sagas/room.ts|const loaderItem = yield* call(getMessageById, loaderId);"
	"app/sagas/room.ts|yield getMoreMessages({ rid, t, loaderItem });"
)

WATERMELON_DATABASE="$REPO_ROOT/node_modules/@nozbe/watermelondb/Database/index.js"
if [ -f "$WATERMELON_DATABASE" ] && ! grep -qF "this._workQueue._abortPendingWork();" "$WATERMELON_DATABASE"; then
	echo "DRIFT @nozbe/watermelondb: unsafeResetDatabase no longer aborts the writes queued behind it"
	STATUS=1
fi

for anchor in "${ANCHORS[@]}"; do
	file="${anchor%%|*}"
	text="${anchor#*|}"
	if ! grep -qF -- "$text" "$REPO_ROOT/$file"; then
		echo "DRIFT $file no longer has: $text"
		STATUS=1
	fi
done

if ! grep -A7 -F "const requestedRecords = await fetchRoomRecords(msgCollection, rid, requestedIds);" "$REPO_ROOT/app/lib/methods/updateMessages.ts" | grep -qF "const isLoaderGone = loaderItem"; then
	echo "DRIFT app/lib/methods/updateMessages.ts: the isLoaderGone check no longer follows the allMessagesRecords query inside db.write"
	STATUS=1
fi

if [ "$(grep -c "updateMessages({" "$REPO_ROOT/app/lib/methods/loadMessagesForRoom.ts")" != 2 ] ||
	[ "$(grep -c "updateMessages({" "$REPO_ROOT/app/lib/methods/loadNextMessages.ts")" != 2 ]; then
	echo "DRIFT loadMessagesForRoom.ts or loadNextMessages.ts: the number of updateMessages calls changed"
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
		12) echo "breaks $(node -e 'console.log(JSON.parse(process.argv[1]).name)' "$result")" ;;
		*)
			echo "ERROR $run: the model did not check (see $dir/checker.out)" >&2
			return 2
			;;
	esac
}

current() {
	local out
	out="$(variant current "$RULES")" || return 1
	case $out in
		holds*) echo "PASS    current code: every rule holds (${out#holds } distinct states)" ;;
		*)
			echo "FAIL    current code: $out (see $WORK/current/checker.out)"
			return 1
			;;
	esac
}

mutant() {
	local label="$1" rule="$2"
	shift 2
	local out
	out="$(variant "mutant-$label-$rule" "$rule" "$@")"
	case $? in
		0) ;;
		3)
			echo "STALE   mutant $label: a mutated text is gone from the model"
			return 1
			;;
		*) return 1 ;;
	esac
	case $out in
		"breaks $rule") echo "CAUGHT  mutant $label: $rule" ;;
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
	local failed=0 trace
	for trace in $TRACES; do
		if [ ! -f "$dir/$trace.jsonl" ]; then
			echo "FAIL    conformance $trace: no recorded run (see $dir/jest.log)"
			failed=1
		elif (cd "$SKILL_DIR/model" && everystate conform -trace "$dir/$trace.jsonl" "$MODEL.tla" >"$dir/$trace.out" 2>&1); then
			echo "CONFORMS $trace"
		else
			echo "FAIL    conformance $trace: the real updateMessages left the model (see $dir/$trace.out)"
			failed=1
		fi
	done
	return $failed
}

PIDS=()
current &
PIDS+=($!)
conformance &
PIDS+=($!)
mutant no-loader-guard LoaderGoneNeverWrites "ELSE IF IsLoaderGone(r)" "ELSE IF FALSE" &
PIDS+=($!)
mutant no-loader-guard StoredLoaderWrittenOnce "ELSE IF IsLoaderGone(r)" "ELSE IF FALSE" &
PIDS+=($!)
mutant guard-before-write LoaderGoneNeverWrites "ELSE IF IsLoaderGone(r)" "ELSE IF ~storedWhenAnswered[r]" &
PIDS+=($!)
mutant guard-always-skips StoredLoaderWrittenOnce "IsLoaderGone(r) == ~loaderStored" "IsLoaderGone(r) == TRUE" &
PIDS+=($!)
mutant loader-not-destroyed StoredLoaderWrittenOnce \
	"/\ DestroyLoader
            /\ leftLoaderStored'" "/\ UNCHANGED <<loaderStored, loaderRemovals>>
            /\ leftLoaderStored'" &
PIDS+=($!)
mutant empty-next-chunk-ignores-store StoredLoaderWrittenOnce "THEN /\ IF loaderStored" "THEN /\ IF TRUE" &
PIDS+=($!)

FAILED=0
for job in "${PIDS[@]}"; do
	wait "$job" || FAILED=1
done
exit $((STATUS | FAILED))
