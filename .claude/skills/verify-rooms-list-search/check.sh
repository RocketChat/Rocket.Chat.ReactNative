#!/usr/bin/env bash
set -uo pipefail

TLA_TS="tla-ts@0.0.10"
TRACE_MESSAGES="2121,2216,2217,2218,2219"
SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
MODEL="roomsListSearch"
STATUS=0
CHECK_MODEL=false
REV=""

while [ $# -gt 0 ]; do
	case "$1" in
		--model) CHECK_MODEL=true ;;
		--rev) REV="$2"; shift ;;
		*) echo "unknown option $1"; exit 2 ;;
	esac
	shift
done

RECORDED_CURRENT="noRoomsFoundMatchesCurrentText"
RECORDED_DEVELOP="loadingOnlyWhileTypedSearchInFlight noRoomsFoundMatchesCurrentText noRoomsFoundOnlyAfterEmptyResult nothingLandsAfterStop"

echo "Tool output: $WORK"

USE_SEARCH="app/views/RoomsListView/hooks/useSearch.ts"
INDEX="app/views/RoomsListView/index.tsx"
NATIVE_HEADER="app/views/RoomsListView/hooks/useNativeRoomsListHeader.tsx"
JS_HEADER="app/views/RoomsListView/hooks/useJsRoomsListHeader.tsx"
HEADER="app/views/RoomsListView/components/Header.tsx"
PROVIDER="app/views/RoomsListView/contexts/RoomsSearchProvider.tsx"
SEARCH="app/lib/methods/search.ts"
DEBOUNCE="app/lib/methods/helpers/debounce.ts"

ANCHORS=(
	"$USE_SEARCH|searchResults: IRoomItem[] | undefined;"
	"$USE_SEARCH|searchResults: undefined"
	"$USE_SEARCH|return initialState;"
	"$USE_SEARCH|searching: action.payload"
	"$USE_SEARCH|const runSearch = useCallback(async (text: string) => {"
	"$USE_SEARCH|searchId.current += 1;"
	"$USE_SEARCH|const isStale = () => currentSearchId !== searchId.current;"
	"$USE_SEARCH|const hasQuery = text.trim().length > 0;"
	"$USE_SEARCH|dispatch({ type: 'SET_SEARCHING', payload: hasQuery });"
	"$USE_SEARCH|const localData = await searchLocal({ text });"
	"$USE_SEARCH|dispatch({ type: 'SEARCH_LOCAL', payload: localData as IRoomItem[] });"
	"$USE_SEARCH|const result = await searchRemote({ text, localData });"
	"$USE_SEARCH|dispatch({ type: 'SEARCH_SUCCESS', payload: result as IRoomItem[] });"
	"$USE_SEARCH|dispatch({ type: 'SEARCH_FAILURE' });"
	"$USE_SEARCH|if (!state.searchEnabled) return;"
	"$USE_SEARCH|}, 500);"
	"$USE_SEARCH|runSearch('');"
	"$USE_SEARCH|searchBarRef.current?.cancelSearch();"
	"$USE_SEARCH|useEffect(() => stopSearch, [server, stopSearch]);"
	"$INDEX|if (searchEnabled && searchResults?.length === 0) {"
	"$INDEX|return <BackgroundContainer text={i18n.t('No_rooms_found')} />;"
	"$INDEX|data={searchEnabled ? searchResults : subscriptions}"
	"$NATIVE_HEADER|onFocus: searchEnabled ? undefined : startSearch,"
	"$NATIVE_HEADER|onChangeText: search,"
	"$NATIVE_HEADER|onCancel: resetSearch"
	"$NATIVE_HEADER|const cancelSearchAction: IHeaderAction = { label: i18n.t('Cancel'), onPress: stopSearch };"
	"$JS_HEADER|onPress: startSearch"
	"$JS_HEADER|<HeaderButton.Item iconName='close' onPress={stopSearch} />"
	"$JS_HEADER|const headerTitle = () => <RoomsListHeaderView search={search} searchEnabled={searchEnabled} />;"
	"$HEADER|return <SearchHeader onSearchChangeText={search}"
	"$PROVIDER|const { searching, searchEnabled, searchResults, startSearch, stopSearch, resetSearch, search, searchBarRef } = useSearch();"
	"$SEARCH|.query(getSubscriptionSearchClause(searchText), Q.sortBy('room_updated_at', Q.desc))"
	"$SEARCH|debounce('cancel');"
	"$SEARCH|if (searchText) {"
	"$SEARCH|console.warn(e);"
	"$DEBOUNCE|return useDebouncedCallback(func, wait || 1000, options);"
)

BLOCKS=(
	"$USE_SEARCH|case 'START_SEARCH':|4|searchEnabled: true|START_SEARCH no longer only sets searchEnabled: true"
	"$USE_SEARCH|const startSearch = useCallback(() => {|3|runSearch('');|startSearch no longer runs the empty-text search at once"
	"$USE_SEARCH|const startSearch = useCallback(() => {|2|search.cancel();|startSearch no longer cancels the pending debounce"
	"$USE_SEARCH|const resetSearch = useCallback(() => {|1|searchId.current += 1;|resetSearch no longer bumps searchId"
	"$USE_SEARCH|const resetSearch = useCallback(() => {|2|search.cancel();|resetSearch no longer cancels the pending debounce"
	"$USE_SEARCH|case 'SEARCH_FAILURE':|5|searchResults: state.searchResults ?? []|SEARCH_FAILURE no longer turns not-loaded results into []"
	"$USE_SEARCH|const localData = await searchLocal({ text });|1|if (isStale()) return;|the stale guard right after searchLocal is gone"
	"$USE_SEARCH|const result = await searchRemote({ text, localData });|1|if (isStale()) return;|the stale guard right after searchRemote is gone"
	"$USE_SEARCH|} catch (e) {|1|if (isStale()) return;|the stale guard before SEARCH_FAILURE is gone"
	"$INDEX|if (searchEnabled && searchResults?.length === 0) {|2|return <ActivityIndicator />;|the empty-results branch no longer shows the full-screen spinner while searching"
	"$INDEX|ListFooterComponent={|2|searching ? (|the list footer no longer shows a spinner while searching"
)

read_file() {
	if [ -n "$REV" ]; then
		git -C "$REPO_ROOT" show "$REV:$1" 2>/dev/null
	else
		cat "$REPO_ROOT/$1" 2>/dev/null
	fi
}

for anchor in "${ANCHORS[@]}"; do
	file="${anchor%%|*}"
	text="${anchor#*|}"
	if ! read_file "$file" | grep -qF -- "$text"; then
		echo "DRIFT $file no longer has: $text"
		STATUS=1
	fi
done

for block in "${BLOCKS[@]}"; do
	IFS='|' read -r file start lines expected meaning <<<"$block"
	if ! read_file "$file" | grep -A"$lines" -F -- "$start" | grep -qF -- "$expected"; then
		echo "DRIFT $file: $meaning"
		STATUS=1
	fi
done

run_model() {
	local run="$1"
	shift
	local dir="$WORK/$run"
	mkdir -p "$dir"
	python3 - "$SKILL_DIR/model/$MODEL.ts" "$dir/$MODEL.ts" "$@" <<'PY' || return 3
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
	(cd "$dir" && pnpm dlx "$TLA_TS" "$MODEL.ts" -workers auto -continue -suppressMessages "$TRACE_MESSAGES" >tlc.out 2>&1)
	local code=$?
	if grep -q "Deadlock reached" "$dir/tlc.out"; then
		echo "deadlock"
		return 0
	fi
	if ! grep -q "states generated" "$dir/tlc.out" || grep -q "TlaTypeScriptError\|error TS" "$dir/tlc.out"; then
		echo "ERROR $run: the model did not check (exit $code, see $dir/tlc.out)" >&2
		return 2
	fi
	if grep -q "TLC threw an unexpected exception" "$dir/tlc.out" || ! grep -q " 0 states left on queue\." "$dir/tlc.out"; then
		echo "ERROR $run: TLC stopped before exploring every state (see $dir/tlc.out)" >&2
		return 2
	fi
	sed -n 's/^Error: Invariant \([A-Za-z]*\) is violated\.$/\1/p' "$dir/tlc.out" | sort -u | tr '\n' ' ' | sed 's/ $//'
}

expect() {
	local label="$1" recorded="$2"
	shift 2
	local found
	found="$(run_model "$@")"
	case $? in
		0) ;;
		3) echo "STALE $label: a mutated text is gone from the model"; STATUS=1; return ;;
		*) STATUS=2; return ;;
	esac
	if [ "$found" = "$recorded" ]; then
		if [ -z "$found" ]; then echo "PASS  $label: every rule holds"; else echo "KNOWN $label: breaks $found"; fi
	else
		echo "FAIL  $label: breaks '${found:-nothing}', recorded '${recorded:-nothing}'"
		[ "$STATUS" -eq 0 ] && STATUS=1
	fi
}

CURRENT=("const CODE: string = 'current';" "const CODE: string = 'current';")
DEVELOP=("const CODE: string = 'current';" "const CODE: string = 'develop';")

mutant() {
	local label="$1" rule="$2"
	shift 2
	local found
	found="$(run_model "mutant-$label" "${CURRENT[@]}" "$@")"
	case $? in
		0) ;;
		3) echo "STALE   mutant $label: a mutated text is gone from the model"; STATUS=1; return ;;
		*) STATUS=2; return ;;
	esac
	if [[ " $found " == *" $rule "* ]]; then
		echo "CAUGHT  mutant $label: $rule"
	elif [ "$found" = "deadlock" ]; then
		echo "DEADLOCK mutant $label: TLC reached a deadlock before $rule could break"
		[ "$STATUS" -eq 0 ] && STATUS=1
	else
		echo "MISSED  mutant $label: $rule still holds"
		[ "$STATUS" -eq 0 ] && STATUS=1
	fi
}

expect "current code (3 search calls, 2 stops)" "$RECORDED_CURRENT" current

if $CHECK_MODEL; then
	expect "current code (4 search calls, 3 stops)" "$RECORDED_CURRENT" current-4 \
		"const MAX_SEARCH_CALLS = 3;" "const MAX_SEARCH_CALLS = 4;" \
		"const MAX_STOPS = 2;" "const MAX_STOPS = 3;"
	expect "pre-fix develop 044a5baa95 (3 search calls)" "$RECORDED_DEVELOP" develop "${DEVELOP[@]}"
	mutant "no-stale-guard-after-searchLocal" resultsFromLatestSearch \
		"	if (isStale(slot)) {
		settle(slot);
		return;
	}" "	if (isStale(slot) && CODE === 'never') {
		settle(slot);
		return;
	}"
	mutant "no-stale-guard-after-searchRemote" resultsFromLatestSearch \
		"	if (stale) return;
	dispatchSearchSuccess(slot, payload);" "	dispatchSearchSuccess(slot, payload);"
	mutant "stop-keeps-searchId" nothingLandsAfterStop \
		"		searchId += 1;
		pendingDebounce = 'none';" "		pendingDebounce = 'none';"
	mutant "empty-text-search-keeps-searching" loadingOnlyWhileTypedSearchInFlight \
		"dispatchSetSearching(slot, query(text) !== '');" "if (query(text) !== '') dispatchSetSearching(slot, true);"
	mutant "searching-for-empty-text" loadingOnlyWhileTypedSearchInFlight \
		"dispatchSetSearching(slot, query(text) !== '');" "dispatchSetSearching(slot, true);"
	mutant "start-keeps-pending-debounce" openRunsOneEmptySearch \
		"		pendingDebounce = 'none';
		searchCalls += 1;" "		searchCalls += 1;"
	mutant "stop-keeps-pending-debounce" nothingLandsAfterStop \
		"		searchId += 1;
		pendingDebounce = 'none';" "		searchId += 1;"
	mutant "failure-keeps-results-not-loaded" blankOnlyWhileSearchPending \
		"	if (CODE !== 'develop' && searchResults === 'null') {" "	if (CODE === 'never' && searchResults === 'null') {"
	mutant "empty-array-placeholder" noRoomsFoundOnlyAfterEmptyResult \
		"let searchResults: Results = CODE === 'develop' ? 'empty' : 'null';" "let searchResults: Results = 'empty';" \
		"	searchResults = CODE === 'develop' ? 'empty' : 'null';
	resultsFrom = 'none';" "	searchResults = 'empty';
	resultsFrom = 'none';"
fi

exit "$STATUS"
