#!/usr/bin/env bash
set -uo pipefail

TLA_TS="tla-ts@0.0.10"
SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
STATUS=0
MODEL="loadMoreAfterClearCache"
WORKERS="${WORKERS:-auto}"

RULES="loaderGoneNeverWrites storedLoaderWrittenOnce"

echo "Tool output: $WORK"

ANCHORS=(
	"app/lib/methods/updateMessages.ts|return db.write(async () => {"
	"app/lib/methods/updateMessages.ts|.query(Q.where('rid', rid), Q.or(Q.where('id', Q.oneOf(messagesIds)), Q.where('t', Q.oneOf(MESSAGE_TYPE_ANY_LOAD))))"
	"app/lib/methods/updateMessages.ts|const isLoaderGone = loaderItem && !allMessagesRecords.some(record => record.id === loaderItem.id);"
	"app/lib/methods/updateMessages.ts|if (isLoaderGone) {"
	"app/lib/methods/updateMessages.ts|update.find(i2 => i1.id === generateLoadMoreId(i2._id as string))"
	"app/lib/methods/updateMessages.ts|msgsToDelete = allMessagesRecords.filter(i1 => remove.find(i2 => i1.id === i2._id));"
	"app/lib/methods/updateMessages.ts|loadersToDelete.push(loaderItem.prepareDestroyPermanently());"
	"app/lib/methods/updateMessages.ts|await db.batch(allRecords);"
	"app/lib/methods/loadMessagesForRoom.ts|if (!args.loaderItem && batchesFetched === 1) {"
	"app/lib/methods/loadMessagesForRoom.ts|await updateMessages({ rid: args.rid, update: messages, loaderItem: args.loaderItem });"
	"app/lib/methods/loadNextMessages.ts|await updateMessages({ rid: args.rid, update: [], remove: [{ _id: args.loaderItem.id }] });"
	"app/lib/methods/loadNextMessages.ts|await updateMessages({ rid: args.rid, update: messages, loaderItem: args.loaderItem });"
	"app/lib/methods/getMoreMessages.ts|return loadMessagesForRoom({"
	"app/lib/methods/getMoreMessages.ts|return loadNextMessages({"
	"app/lib/methods/clearCache.ts|await db.write(() => db.unsafeResetDatabase());"
	"app/sagas/room.js|const requestChan = yield actionChannel(types.ROOM.HISTORY_REQUEST);"
	"app/sagas/room.js|const loaderItem = yield getMessageById(loaderId);"
	"app/sagas/room.js|yield getMoreMessages({ rid, t, tmid, loaderItem });"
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

if ! grep -A3 -F ".query(Q.where('rid', rid), Q.or(" "$REPO_ROOT/app/lib/methods/updateMessages.ts" | grep -qF "const isLoaderGone = loaderItem"; then
	echo "DRIFT app/lib/methods/updateMessages.ts: the isLoaderGone check no longer follows the allMessagesRecords query inside db.write"
	STATUS=1
fi

if [ "$(grep -c "updateMessages({" "$REPO_ROOT/app/lib/methods/loadMessagesForRoom.ts")" != 2 ] ||
	[ "$(grep -c "updateMessages({" "$REPO_ROOT/app/lib/methods/loadNextMessages.ts")" != 2 ]; then
	echo "DRIFT loadMessagesForRoom.ts or loadNextMessages.ts: the number of updateMessages calls changed"
	STATUS=1
fi

variant() {
	local run="$1" only="$2"
	shift 2
	local dir="$WORK/$run"
	mkdir -p "$dir"
	python3 - "$SKILL_DIR/model/$MODEL.ts" "$dir/$MODEL.ts" "$only" "$RULES" "$@" <<'PY' || return 3
import sys
source, target, only, rules = sys.argv[1:5]
edits = sys.argv[5:]
text = open(source).read()
for find, replace in zip(edits[0::2], edits[1::2]):
    if find not in text:
        sys.exit(1)
    text = text.replace(find, replace, 1)
if only != "all":
    for rule in rules.split():
        if rule != only:
            text = text.replace(f"export const {rule} = ", f"const {rule} = ", 1)
open(target, "w").write(text)
PY
	(cd "$dir" && pnpm dlx "$TLA_TS" "$MODEL.ts" -workers "$WORKERS" >tlc.out 2>&1)
	local code=$?
	if grep -q "Invariant [A-Za-z]* is violated" "$dir/tlc.out"; then
		grep -o "Invariant [A-Za-z]* is violated" "$dir/tlc.out" | head -1 | awk '{print $2}'
	elif grep -q "Deadlock reached" "$dir/tlc.out"; then
		echo "deadlock"
	elif [ $code -ne 0 ] || ! grep -q "Model checking completed. No error has been found." "$dir/tlc.out"; then
		echo "ERROR $run: the model did not check (see $dir/tlc.out)" >&2
		return 2
	fi
}

current() {
	local out
	out="$(variant current all)" || return 1
	if [ -z "$out" ]; then
		echo "PASS    current code: every rule holds"
	else
		echo "FAIL    current code: breaks $out (see $WORK/current/tlc.out)"
		return 1
	fi
	return $STATUS
}

mutant() {
	local label="$1" rule="$2"
	shift 2
	local out
	out="$(variant "mutant-$label-$rule" "$rule" "$@")"
	case $? in
		0) ;;
		3) echo "STALE   mutant $label: a mutated text is gone from the model"; return 1 ;;
		*) return 1 ;;
	esac
	if [ "$out" = "$rule" ]; then
		echo "CAUGHT  mutant $label: $rule"
	elif [ "$out" = "deadlock" ]; then
		echo "DEADLOCK mutant $label: TLC reached a deadlock before $rule could fail"
		return 1
	else
		echo "MISSED  mutant $label: $rule still holds"
		return 1
	fi
	return $STATUS
}

NO_LOADER_GUARD=("	if (isLoaderGone(r)) {
		stage[r] = 'skipped';
		return;
	}
" "")

PIDS=()
current &
PIDS+=($!)
mutant no-loader-guard loaderGoneNeverWrites "${NO_LOADER_GUARD[@]}" &
PIDS+=($!)
mutant no-loader-guard storedLoaderWrittenOnce "${NO_LOADER_GUARD[@]}" &
PIDS+=($!)
mutant guard-before-write loaderGoneNeverWrites \
	"	if (isLoaderGone(r)) {" "	if (!loaderStoredWhenCalled[r]) {" &
PIDS+=($!)
mutant guard-always-skips storedLoaderWrittenOnce \
	"const isLoaderGone = (r: Request) => !loaderStored;" "const isLoaderGone = (r: Request) => true;" &
PIDS+=($!)
mutant loader-not-destroyed storedLoaderWrittenOnce \
	"	destroyLoader();
	leftLoaderStored[r] = loaderStored;" "	leftLoaderStored[r] = loaderStored;" &
PIDS+=($!)
mutant empty-next-chunk-ignores-store storedLoaderWrittenOnce \
	"		if (loaderStored) {
			destroyLoader();" "		if (true) {
			destroyLoader();" &
PIDS+=($!)

FAILED=0
for job in "${PIDS[@]}"; do
	wait "$job" || FAILED=1
done
exit $((STATUS | FAILED))
