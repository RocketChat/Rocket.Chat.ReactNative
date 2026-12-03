---
name: verify-rooms-list-search
description: Model-checks the Rooms list search (useSearch in app/views/RoomsListView/hooks/useSearch.ts with its reducer, the 500 ms debounced search, startSearch, resetSearch, stopSearch, the searchId stale guard and the server-change stop; what RoomsListView/index.tsx renders from searchEnabled, searching and searchResults; the native and JS header callers; searchLocal and searchRemote in app/lib/methods/search.ts) over every order of opening search, typing, the debounce firing, searchLocal and searchRemote settling or failing, Cancel, close and server changes. Use before merging a change to those files, or when the rooms list search shows a spinner with nothing typed, flashes "No rooms found" before results, shows results for older text, keeps a spinner forever, or shows another server's rooms after switching servers.
metadata:
  covers:
    - app/views/RoomsListView/hooks/useSearch.ts
    - app/views/RoomsListView/index.tsx
    - app/views/RoomsListView/hooks/useNativeRoomsListHeader.tsx
    - app/views/RoomsListView/hooks/useJsRoomsListHeader.tsx
    - app/views/RoomsListView/components/Header.tsx
    - app/views/RoomsListView/contexts/RoomsSearchProvider.tsx
    - app/lib/methods/search.ts
    - app/lib/methods/helpers/debounce.ts
  check: $SKILL_DIR/check.sh
  check-model: $SKILL_DIR/check.sh --model
  sync: 9d319f772ccf52c2e01a493b02a497f2c74dfa46
---

# Verify the Rooms list search

One tla-ts model, `model/roomsListSearch.ts`, checked by TLC over every order of its events. It mirrors the `useSearch` hook (state, reducer, debounced `search`, `searchId`), what `RoomsListView` renders from it, and the outcomes of `searchLocal` and `searchRemote`. `model/roomsListSearch.view.ts` labels states and steps for `/statechart`.

## The model

State mirrored from the code: `searchEnabled`, `searching`, `searchResults` (`'empty'` for `[]`, `'rooms'` for a non-empty array, `'null'` for `undefined`, results not loaded yet), `searchId` (`searchId.current`), `pendingDebounce` (the trailing call the `use-debounce` timer holds, or `'none'`), and the search bar text `barText`. Each search, from an open or from the debounce, takes the next slot (`s1`..`s7`) that remembers its `currentSearchId`, its text and its phase: awaiting `searchLocal`, awaiting `searchRemote`, or settled.

Text values: `''`, `' '` (trims to empty), `'a'`, `'b'`. `query()` is `text.trim()`.

Events (exported actions):

- `startSearch`: the native search bar's `onFocus` (only set while search is off) or the JS header's search button (only shown while search is off). Dispatches `START_SEARCH`, cancels the pending debounce (`search.cancel()`), then calls `runSearch('')` at once. `runSearch` has no `searchEnabled` check.
- `typeText(text)`: the native bar's `onChangeText` or the JS `SearchHeader`'s `onSearchChangeText`, both `search`. Only while search is on. `search()` replaces the debounce's pending call (trailing edge, latest arguments).
- `debounceFires`: the 500 ms timer runs the debounced wrapper, which returns if `state.searchEnabled` is false and otherwise calls `runSearch(text)`: bump `searchId`, dispatch `SET_SEARCHING` with `text.trim().length > 0`. The wrapper closes over its render's `state.searchEnabled`; `use-debounce` stores the latest wrapper in a ref from an effect, so the timer reads the `searchEnabled` of the last committed render. `debounceSeesOpenSearch` models that gap: a server-change stop (dispatched from an effect cleanup, not a discrete event) leaves it true until `rerender` runs, and while it is true the wrapper still sees search open.
- `nativeBarEmitsEmptyText`: on iOS 26 (`hasNativeHeaderBar`), `RNSSearchBar` `searchBarCancelButtonClicked` sends `onCancel` and then `onChangeText('')`, both for a tap on the bar's Cancel and for `stopSearch`'s `searchBarRef.current?.cancelSearch()` (close, tablet Cancel, Android back, server change). The events arrive after the stop, so `onChangeText: search` arms the debounce with `''` while search is off. `NATIVE_BAR_EMITS_EMPTY_TEXT` turns it off (JS header). Native events keep their order, so it arrives before the next open or typed text; the extra `resetSearch` from `onCancel` changes nothing and is not modelled.
- `rerender`: the render after a server-change stop commits and `use-debounce` picks up the wrapper that sees search closed.
- `searchLocalSettles(slot, empty | rooms | rejects)`: `searchLocal` resolves or rejects (WatermelonDB). Empty text returns every subscription, so `''` resolves `rooms` or, with no subscriptions at all, `empty`. A stale search (`currentSearchId !== searchId.current`) returns without dispatching. Otherwise `SEARCH_LOCAL`, or `SEARCH_FAILURE` on a rejection. For trimmed-empty text, `searchRemote` returns `localData` without awaiting the network, so `SEARCH_SUCCESS` lands in the same step: no event can run between those microtasks.
- `searchRemoteSettles(slot, localData | spotlightAddsRooms)`: only for non-empty trimmed text. `searchRemote` never rejects: a spotlight failure, and a newer `searchRemote` cancelling it through the module-level `debounce('cancel')`, both resolve with `localData`. Stale → nothing; else `SEARCH_SUCCESS`.
- `stopSearch(searchBarCancel | closeButton | serverChange)`: the native bar's `onCancel` (`resetSearch`), the tablet Cancel action, the JS close button, Android back, or tapping a result or a section header in `RoomsListView` (`stopSearch`), and the `useEffect(() => stopSearch, [server, stopSearch])` cleanup when the server changes (also while search is off; it also stands for tapping a room or a section header while search is off, which runs the same `stopSearch`). All go through `resetSearch`, which bumps `searchId`, cancels the pending debounce and dispatches `STOP_SEARCH` (back to `initialState`). The bar text goes back to `''`.

`screen()` mirrors `RoomsListView`'s render: search on with `searchResults?.length === 0` (an empty array, not `undefined`) shows the full-screen `ActivityIndicator` while `searching`, else the "No rooms found" `BackgroundContainer`; otherwise the list (search results, possibly `undefined` and so empty, or subscriptions) with an `ActivityIndicator` footer while `searching`, also on the subscriptions list.

Bookkeeping that is not code (the rules read it): `pendingFromNativeBar` (the pending call came from `nativeBarEmitsEmptyText`), `openSearchSuperseded`, `latestSearch` (the last search started since the last stop), `startedBeforeStop` (a search in flight when search stopped), `debounceArmedBeforeStop` (a debounce call pending when search stopped and not replaced since), `resultsFrom` (which search wrote the results on screen), `landedAfterStop`, `olderOverwroteNewer`.

Constants: `CODE` (`'current'` is the code at the sync commit; `'develop'` is the code before the open-search fix, at 044a5baa95, kept to show what the fix changed), `MAX_SEARCH_CALLS = 3` (calls to `search()` plus opens), `MAX_STOPS = 2`, `NATIVE_BAR_EMITS_EMPTY_TEXT`, `SEARCH_LOCAL_CAN_REJECT` (set `false` in a copy to see paths that need no database failure).

The current code (`CODE = 'current'`): opening search dispatches `START_SEARCH`, which only sets `searchEnabled`, and starts the `''` local search at once, without the debounce. `SET_SEARCHING` sets `searching` to whether the trimmed text is non-empty. `STOP_SEARCH` resets to the initial state (results `undefined`); `SEARCH_FAILURE` turns results not loaded yet into `[]`, so a failed first search shows "No rooms found" instead of a blank list. `resetSearch` bumps `searchId` and cancels the pending debounce; the cancel is what stops a search typed just before a server change, whose timer can still see search open. `startSearch` cancels the pending debounce before its `''` search: the native bar sends `onChangeText('')` after `onCancel`, which arms a `''` call after the stop, and without the cancel a reopen within 500 ms would run a second `''` search that makes the open's search stale (`openRunsOneEmptySearch`). The wrapper's `state.searchEnabled` check drops that call when search stays off; removing it breaks no rule (the `''` results it writes while off are what the next open shows), so no mutant targets it. With results `undefined`, the screen shows neither spinner nor "No rooms found".

## Rules

| Rule                                  | Plain sentence                                                                                                              | Harm when broken                                                                                                  |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `loadingOnlyWhileTypedSearchInFlight` | `searching` (full-screen or footer spinner) is true only while the latest search, for non-empty trimmed text, is in flight. | Opening search, or clearing the text, shows a spinner though nothing is being searched.                           |
| `noRoomsFoundOnlyAfterEmptyResult`    | "No rooms found" shows only when the empty results on screen were written by a search started since search was last opened. | "No rooms found" flashes as a placeholder before any result, or after a failed search, or from a pre-stop search. |
| `noRoomsFoundMatchesCurrentText`      | Stricter: "No rooms found" shows only when the empty results came from a search for the text now in the bar.                | "No rooms found" for text the user has already changed, until the next search lands.                              |
| `nothingLandsAfterStop`               | After a stop (Cancel, close, server change), no search that was in flight or waiting on the debounce dispatches anything.   | Old results, or another server's rooms, appear when search reopens; the spinner turns off for the wrong search.   |
| `resultsFromLatestSearch`             | Only the latest started search writes results: an older, slower search never overwrites a newer one.                        | Results for text the user already replaced.                                                                       |
| `blankOnlyWhileSearchPending`         | An open search shows a blank list (results `undefined`) only while a search is in flight or waiting on the debounce.        | A failed or dropped search leaves a blank list with no spinner and no "No rooms found".                           |
| `openRunsOneEmptySearch`              | Opening search runs one `''` search: an `onChangeText('')` the native bar sent while search was off never replaces it.      | The open's `''` results are dropped and the list stays blank until the 500 ms debounce runs `''` again.           |

`NoDeadlock` passes through `idle` (`@terminating`): no pending debounce and no search in flight.

## When to run it

When a diff touches a file in `metadata.covers`, adds a caller of `startSearch`, `search`, `resetSearch` or `stopSearch`, or changes `searchLocal`/`searchRemote` signatures or cancellation. Look functions up by name; lines move.

## Run

```sh
.claude/skills/verify-rooms-list-search/check.sh            # the gate: anchors + one TLC run, about 5 s
.claude/skills/verify-rooms-list-search/check.sh --model    # also bounds +1, the pre-fix develop code and every mutant, about 5 minutes
.claude/skills/verify-rooms-list-search/check.sh --rev <commit>   # read the anchors from a commit instead of the working tree
```

It runs `pnpm dlx tla-ts@0.0.10 roomsListSearch.ts -workers auto -continue -suppressMessages 2121,2216,2217,2218,2219` on a copy of the model in a fresh `mktemp -d` (printed first), so one run reports every broken rule. Output lines:

- `DRIFT <file> ...`: a code line the model mirrors changed. The model may no longer describe the code: re-read the change and update the model.
- `KNOWN <label>: breaks <rules>`: the broken rules match the recorded ones (`RECORDED_CURRENT`, `RECORDED_DEVELOP` in `check.sh`). `PASS` means none broke and none were recorded.
- `FAIL <label>`: the broken rules differ from the recorded ones.
- `CAUGHT`/`MISSED`/`STALE`/`DEADLOCK` (`--model`): each mutant in `check.sh` breaks one guard of the current code and must break its rule. `STALE` means the mutated text is gone from the model.

Exit 0 only when nothing drifted and every result matches; 1 on drift or a different result; 2 on a tool error.

At the sync commit the gate exits 0 with `KNOWN current code: breaks noRoomsFoundMatchesCurrentText`, a finding in the code recorded so the gate passes until it changes (see the end of Changing the verification). The pre-fix code (044a5baa95, `--model`) breaks `loadingOnlyWhileTypedSearchInFlight noRoomsFoundMatchesCurrentText noRoomsFoundOnlyAfterEmptyResult nothingLandsAfterStop`.

## Reading a result

Read every result with `/statechart` on a copy of `model/roomsListSearch.ts` and `model/roomsListSearch.view.ts` in a `mktemp -d` (or under `.scratch/`): it gives each broken rule's shortest path as numbered steps such as "you open search", "the 500 ms debounce fires", "searchLocal settles by rejecting", "search stops: the server changes". The `tlc.out` from `check.sh` has no traces: `-suppressMessages` drops the trace lines, because `-continue` prints one per violation and they run to gigabytes. Use `/statechart` for paths.

Then replay the path against the real hook in `app/views/RoomsListView/hooks/__tests__/useSearch.test.tsx` (`renderHook` with `searchLocal`/`searchRemote` mocked to deferred promises, fake timers for the 500 ms debounce, `act` around each step; run with `pnpm test -c ~/.config/jest/rocketchat.config.js app/views/RoomsListView/hooks/__tests__/useSearch.test.tsx`). If the path replays, the bug is in the code. If a step cannot happen in the code (a guard the model misses, or two steps the code runs in one microtask chain), the model is wrong: fix it and rerun. Never weaken a rule to make it pass.

## Changing the verification

When covered code changes on purpose:

1. Mirror it in the model. Each model function is named after the code it mirrors: `dispatchStartSearch`, `dispatchSetSearching`, `dispatchSearchLocal`, `dispatchSearchSuccess`, `dispatchSearchFailure`, `dispatchStopSearch` are the reducer cases; `search`, `runSearch` (the debounced callback body up to the first await), `startSearch`, `stopSearch` (also `resetSearch` and the server effect), `isStale`, `searchLocalSettles`, `searchRemoteSettles` are the hook; `screen()` is `RoomsListView`'s render. Change the `current` branches (the code outside `CODE === 'develop'`); leave the `develop` branches as the pre-fix reference.
2. Update `ANCHORS` and `BLOCKS` in `check.sh` to the new lines.
3. Rerun `check.sh --model`, read each changed result with `/statechart`, and update `RECORDED_CURRENT` to what the new code breaks only after you have replayed or explained each rule. Retarget any `STALE` mutant at the new text of the same guard.
4. Move the sync commit forward.

`noRoomsFoundMatchesCurrentText` is recorded as breaking on the current code: "you open search, you type 'a', the '' searchLocal settles with zero rooms" shows "No rooms found" for 'a' during the 500 ms before 'a' is searched. Results for older text staying on screen while the debounce waits is the search's design; record it unless that changes.

`openRunsOneEmptySearch` broke at 906a22792c, which dropped `search.cancel()` from `startSearch`: "search stops (native Cancel), the native search bar sends onChangeText(''), you open search, the 500 ms debounce fires" ran a second `''` search. The cancel is back and the mutant `start-keeps-pending-debounce` guards it; `useSearch.test.tsx` replays the path against the real hook.

## Coverage

Sync commit: `9d319f772ccf52c2e01a493b02a497f2c74dfa46` (also `metadata.sync`). To list changes since:

```sh
git diff 9d319f772ccf52c2e01a493b02a497f2c74dfa46 -- app/views/RoomsListView/hooks/useSearch.ts app/views/RoomsListView/index.tsx app/views/RoomsListView/hooks/useNativeRoomsListHeader.tsx app/views/RoomsListView/hooks/useJsRoomsListHeader.tsx app/views/RoomsListView/components/Header.tsx app/views/RoomsListView/contexts/RoomsSearchProvider.tsx app/lib/methods/search.ts app/lib/methods/helpers/debounce.ts
```

| Code                                                                                                                                                      | Model                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `useSearch.ts` `searchReducer`, `initialState`                                                                                                            | `dispatch*` helpers, initial `searchEnabled`/`searching`/`searchResults`                                        |
| `useSearch.ts` debounced `search` (500 ms, `state.searchEnabled` check, `searchId`, `isStale`)                                                            | `search`, `debounceFires`, `runSearch`, `isStale`, `searchLocalSettles`, `searchRemoteSettles`                  |
| `useSearch.ts` `startSearch`, `resetSearch`, `stopSearch`, server `useEffect`                                                                             | `startSearch`, `stopSearch(caller)`                                                                             |
| `index.tsx` `RoomsListView` render from `searchEnabled`, `searching`, `searchResults`; `stopSearch` from Android back, `onPressItem`, `onOpenSection`        | `screen()`; `stopSearch('closeButton')`, or `stopSearch('serverChange')` while search is off                     |
| `useNativeRoomsListHeader.tsx` `onFocus`, `onChangeText`, `onCancel`, `cancelSearchAction`; `RNSSearchBar` `cancelSearch` events                          | guards of `startSearch`, `typeText`, `stopSearch('searchBarCancel' / 'closeButton')`, `nativeBarEmitsEmptyText` |
| `useJsRoomsListHeader.tsx` search `onPress`, close button; `Header.tsx` `SearchHeader`                                                                    | `startSearch`, `stopSearch('closeButton')`, `typeText`                                                          |
| `search.ts` `localSearchSubscription` (trim, empty text matches all), `searchRemote` (spotlight only for trimmed text, cancel, catch returns `localData`) | outcomes of `searchLocalSettles` and `searchRemoteSettles`, the one-step `''` search                            |
| `debounce.ts` `useDebounce` → `useDebouncedCallback` (trailing, latest callback)                                                                          | `pendingDebounce`                                                                                               |

Move the sync commit, here and in `metadata.sync`, only to a pushed commit, after you have read the covered code there and confirmed the model describes it (or updated it and rerun).

## Not covered

- Bounds: 3 calls to `search()` (opens plus typed changes), 2 stops, 4 texts. The native bar's `onChangeText('')` after each stop is not counted, so up to `MAX_SEARCH_CALLS + MAX_STOPS` searches run; the 7 slots cover `--model`'s 4 calls and 3 stops, which must give the same broken rules. `check.sh` fails with `ERROR` when TLC stops before exploring every state (an exception such as a slot index out of bounds, or states left on the queue).
- `use-debounce` timing beyond "the pending call fires some time later"; `maxWait` and leading edge are unused. Unmount cancelling the timer is not modelled.
- React rendering details: each step is one committed state; batching inside a step is assumed. The one render gap modelled is the stale debounce wrapper after a server-change stop (`debounceSeesOpenSearch`); Cancel and close are discrete events whose render and effects flush synchronously.
- What results contain beyond empty or not; `announceSearchResultsForAccessibility`; scrolling, `keyExtractor` and `SectionRevealFooter`.
- Native search bar quirks beyond the `onChangeText('')` after a cancel (focus without typing on Android; the second `resetSearch` from `onCancel` after `stopSearch`).
- The `FlatList` `key={listKey(searchEnabled)}` remount that resets scroll on open and close, and `keyExtractor`: neither reads or writes search state.
- Which server's database a search reads: a server change is a stop; the rule `nothingLandsAfterStop` stands for "another server's rooms land".
