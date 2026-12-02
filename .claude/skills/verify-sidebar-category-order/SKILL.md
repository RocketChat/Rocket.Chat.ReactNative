---
name: verify-sidebar-category-order
description: Exhaustively checks the Display options → Category order screen (useCategoryOrder in app/views/CategoryOrderView/hooks/useCategoryOrder.ts) and the rooms list grouping it drives (getGroupOrder, isVisibleGroup, reorderGroups, toSidebarCategories in app/views/RoomsListView/utils/sidebarGroupOrder.ts; buildRoomList in app/views/RoomsListView/utils/groupRooms.ts), for every stored sidebarCategories order over system, custom and dynamic ids, three admin sectionsOrder settings, every showFavorites/groupByType combination, and every order the user can drag the rows into. Use before merging any change to those files or to useSidebarCategories, when letting users move Chats (Conversations) like web, or when the rooms list sections come out in a different order than the user saved, a category disappears or duplicates after reordering, or opening Category order and leaving the rows in place changes the rooms list.
metadata:
  covers:
    - app/views/CategoryOrderView/hooks/useCategoryOrder.ts
    - app/views/RoomsListView/utils/sidebarGroupOrder.ts
    - app/views/RoomsListView/utils/groupRooms.ts
    - app/views/RoomsListView/hooks/useSidebarCategories.ts
  check: $SKILL_DIR/check.sh
  check-model: $SKILL_DIR/check.sh --model
  sync: f01dcdf2a386356b1054f7e3bf8691f4842bfcda
---

# Verify sidebar category order

The real `useCategoryOrder` hook, rendered with the real `useSidebarCategories` against a mocked Redux store (`createMockedStore`, as in `app/views/CategoryOrderView/hooks/__tests__/useCategoryOrder.test.tsx`), runs under Jest in every world of a bounded set. The only fake is `saveSidebarCategories` in `~/lib/services/restApi`, which resolves and records what the hook saved. The saved list then goes through the real `getGroupOrder`, `isVisibleGroup` and `buildRoomList`. No part of the code under check is re-implemented in the harness, except `customNamesOf`, which copies the one-line `customCategoryNames` derivation in `useSidebarCategories` so the rooms list can be built from the saved list.

The harness models the screen the way `app/views/CategoryOrderView/index.tsx` renders it: the rows passed to `SortableList` (the hook's `groups`, or `movableGroups` while the hook still has the pinned row) are draggable, and `pinnedGroup`, when present, is a disabled row under them. A drag can reorder only the draggable rows, so when the user wants the visible groups in order P, the screen calls `saveOrder` with P restricted to the draggable ids.

## Worlds

| Input                      | Values                                                                                                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stored `sidebarCategories` | every ordered subset of `Favorites`, `Conversations`, `Channels`, `work` (custom "Work"), `home` (custom "Home"), `Unread` (dynamic): 1,957 lists, empty included. System ids are stored as `{ _id, name: _id, default: true }`       |
| Admin `sectionsOrder`      | unset (all `SYSTEM_GROUPS`); `Unread, Conversations, Direct_Messages, Channels, Discussions, Teams, Favorites`; `Open_Livechats, Favorites, Conversations, Channels` (a dynamic section not stored, and Teams/Discussions/DM missing) |
| Visibility                 | `showFavorites` × `groupByType`, all four                                                                                                                                                                                             |
| Order the user drags into  | every permutation of the visible groups when there are at most 5 (`CO_MAX_EXHAUSTIVE_VISIBLE`); otherwise 60 (`CO_SAMPLED_PERMUTATIONS`): identity, reverse, each group moved first and last, and seeded shuffles                     |

That is 23,484 worlds and about 740,000 saves, in about 30 s.

## Rules it checks

| Rule                               | Plain sentence                                                                                                                                                                                                                  | Harm when broken                                                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `screenShowsStoredOrder`           | The screen's rows, in render order, are the visible groups in `groupOrder` order, titled `Chats` for `Conversations`, the custom name for a custom category, and `i18n.t(id)` otherwise.                                        | The screen shows an order the rooms list doesn't have.                                                                    |
| `everyVisibleGroupIsDraggable`     | Every visible group, `Conversations` included, is a draggable row.                                                                                                                                                              | Users can't put Chats where they want, as they can on web.                                                                |
| `screenListsOnlyRoomsListSections` | Every row the screen lists is a section the rooms list shows when each listed group has a room.                                                                                                                                 | Users reorder a row that changes nothing they can see.                                                                    |
| `savedOrderIsDraggedOrder`         | After the save, `getGroupOrder(saved, sectionsOrder)` filtered to visible groups is exactly the order the user dragged the rows into.                                                                                           | The rooms list ignores the user's order, e.g. Chats snaps back to last.                                                   |
| `saveKeepsOtherGroups`             | The saved list has no duplicate id; its group order holds the same ids as before; each hidden group keeps its slot; every stored and every `sectionsOrder` dynamic id is kept; stored categories keep their name and `default`. | Reordering loses a custom category, a dynamic section (Unread, omnichannel) or a hidden group's place, or duplicates one. |
| `roomsListFollowsSavedOrder`       | `buildRoomList` on the saved list shows its sections in the saved visible order, and the Conversations section is headed `Chats` when it has a header.                                                                          | The rooms list doesn't follow what was saved.                                                                             |
| `savingShownOrderKeepsStoredOrder` | Saving the rows exactly as the screen shows them leaves `getGroupOrder` unchanged.                                                                                                                                              | Opening Category order and dropping a row in place moves sections in the rooms list.                                      |

`savedOrderIsDraggedOrder` and `roomsListFollowsSavedOrder` together give "the rooms list shows the sections in the dragged order"; they are split so a break says which half failed.

## Known findings at the sync commit

`harness/known-findings.json` lists the rules the code at the sync commit breaks. `check.sh` passes only while exactly those rules break.

1. Chats is forced last (`everyVisibleGroupIsDraggable`, `savedOrderIsDraggedOrder`, `screenShowsStoredOrder`, `savingShownOrderKeepsStoredOrder`). `useCategoryOrder` filters `Conversations` out of `movableGroups`, renders it as the disabled `pinnedGroup`, and `saveOrder` appends it after the dragged ids. Shortest run:
   - Stored `sidebarCategories` empty, admin `sectionsOrder` unset, `showFavorites` on, `groupByType` off.
   - `groupOrder` is `Favorites, Teams, Discussions, Channels, Direct_Messages, Conversations`; the screen shows Favorites, then Chats (disabled).
   - The user wants Chats first: P = `Conversations, Favorites`. Only Favorites can be dragged, so the screen calls `saveOrder(['Favorites'])`.
   - The saved visible order is `Favorites, Conversations`: Chats stays last.
     And saving what is shown moves sections:
   - Admin `sectionsOrder` `Unread, Conversations, …, Favorites`, nothing stored, `showFavorites` on, `groupByType` off: the rooms list shows Chats above Favorites.
   - The screen lists Favorites, then Chats.
   - Saving that order (`saveOrder(['Favorites'])`) stores `Favorites, Direct_Messages, Channels, Discussions, Teams, Conversations`: the rooms list flips to Favorites above Chats.
2. Custom categories listed while grouping is off (`screenListsOnlyRoomsListSections`). With `groupByType` off, `buildRoomList` drops `customCategoryNames` (custom categories hide, their rooms go to Chats), but `useCategoryOrder` still lists them. Shortest run: stored `work`, `sectionsOrder` unset, `showFavorites` and `groupByType` off: the screen lists Work and Chats; the rooms list shows only Chats.

The change the Chats ticket asks for (the hook returns one `groups` list with `Conversations` in its stored position, titled `i18n.t('Chats')`, and `saveOrder(orderedIds)` saves `reorderGroups(groupOrder, orderedIds)`) fixes finding 1 and leaves finding 2. When it lands, `check.sh` prints `FIXED` for the four rules: remove them from `harness/known-findings.json`, update this section, and move the sync commit.

## When to run it

Run it when the diff touches a file in `metadata.covers`, `app/views/CategoryOrderView/index.tsx` or `components/SortableList.tsx` (how rows reach `saveOrder`), `useSaveSidebarCategories`, or the `sidebarCategories`/sort-preference reducers the hook reads.

## Run

```sh
.claude/skills/verify-sidebar-category-order/check.sh
```

It runs `harness/categoryOrder.verify.tsx` once under Jest with `harness/jest.config.js`, which loads the checkout's own `jest.config.js`, so it checks the code in the checkout the skill sits in. Needs `node_modules` (`pnpm install`). Jest's cache and every log go to a fresh `mktemp -d`, printed on the first line.

It prints one line per rule, then the shortest failing world for each broken rule:

- `HOLDS <rule>`: no world broke it.
- `KNOWN <rule>`: it breaks, and it is a recorded finding.
- `NEW-BREAK <rule>`: it breaks and is not recorded.
- `FIXED <rule>`: it is recorded but no longer breaks.
- `ERROR`: the harness did not finish; read the log.

Exit 0 when the broken rules are exactly `known-findings.json`, 1 otherwise, 2 on a tool error.

After you edit the harness or this skill, also run:

```sh
.claude/skills/verify-sidebar-category-order/check.sh --model
```

It reruns the harness once per mutation in `harness/mutations.js` (about 4 minutes). `harness/mutatingTransformer.js` rewrites the target file in memory only. Each mutation must print `CAUGHT` with the rules whose failure count grew. `MISSED` means no rule catches that break any more; `STALE` means the mutation's `from` text is gone: point it at the new text of the same code. The mutations:

- `reorderGroups` ignores the dragged order
- `toSidebarCategories` drops stored dynamic groups
- `toSidebarCategories` rebuilds stored categories instead of keeping them
- `saveOrder` saves only the dragged ids, dropping hidden groups
- the hook hides Favorites
- the hook titles custom categories with `i18n.t` instead of their name
- `buildRoomList` sorts the group order alphabetically
- the Conversations section header is `Conversations` instead of `Chats`

To try a change in memory without editing app code, put mutations in a file of the same shape and run the harness with `CO_MUTATIONS_FILE=<file> CO_MUTANT=<name> pnpm -s jest -c .claude/skills/verify-sidebar-category-order/harness/jest.config.js --ci`; the result is the `CO_RESULT` line.

## Telling a bug from a harness error

Replay the shortest world against the real code: compute `getGroupOrder(stored, sectionsOrder)`, filter with `isVisibleGroup`, follow `saveOrder` through `reorderGroups` and `toSidebarCategories`, then `getGroupOrder` on the result.

- The world is one the app can reach (a stored list the server can hold, an admin `sectionsOrder` it can send, a drag `SortableList` can produce) → bug. Report the steps, the harm from the rules table, and file:line.
- The world is unreachable, or the harness reads the screen differently from `CategoryOrderView/index.tsx` → harness error. Fix `categoryOrder.verify.tsx`, not the rule.

Never weaken a rule to make the current code pass.

## Changing the verification

If the hook's return shape changes, update how the harness reads draggable and shown rows (`hookRows` in `categoryOrder.verify.tsx`) to match `CategoryOrderView/index.tsx`. Once no code returns `movableGroups`/`pinnedGroup`, drop those fallbacks. If a rule's intent changes (for example, grouping-off is meant to show custom categories), update the rule, add or adjust a mutation that breaks the new guard, update `known-findings.json`, and run both commands.

## Coverage

Sync commit: `f01dcdf2a386356b1054f7e3bf8691f4842bfcda` (also `metadata.sync`). Line numbers are at that commit; find functions by name if lines moved. To list what changed since the harness last matched the code:

```sh
git diff f01dcdf2a386356b1054f7e3bf8691f4842bfcda -- app/views/CategoryOrderView/hooks/useCategoryOrder.ts app/views/RoomsListView/utils/sidebarGroupOrder.ts app/views/RoomsListView/utils/groupRooms.ts app/views/RoomsListView/hooks/useSidebarCategories.ts
```

| Code                                                                                                 | What the check covers                                                                                                 |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `app/views/CategoryOrderView/hooks/useCategoryOrder.ts:20-41` `useCategoryOrder`                     | rows shown and draggable, their titles, `saveOrder` for every reachable drag                                          |
| `app/views/RoomsListView/utils/sidebarGroupOrder.ts:35-60` `mergeWithSectionsOrder`, `getGroupOrder` | stored order merged with `sectionsOrder`, dynamic ids dropped, before and after a save                                |
| `app/views/RoomsListView/utils/sidebarGroupOrder.ts:62-76` `isVisibleGroup`                          | which groups are visible for each visibility                                                                          |
| `app/views/RoomsListView/utils/sidebarGroupOrder.ts:78-94` `reorderGroups`, `toSidebarCategories`    | slot-preserving reorder; dynamic ids and stored fields kept                                                           |
| `app/views/RoomsListView/utils/groupRooms.ts:139-238` `groupRooms`, `buildRoomList`                  | section order and the `Chats` header, with no unread, no omnichannel and nothing collapsed                            |
| `app/views/RoomsListView/hooks/useSidebarCategories.ts:15-46` `useSidebarCategories`                 | `groupOrder`, `sectionsOrder`, custom names from the store, on a server with custom categories (8.9.0, valid license) |

Move the sync commit forward, here and in `metadata.sync`, only to a pushed commit, after you have read the covered code at that commit and confirmed the harness still describes it, or updated the harness and rerun. Then update the line numbers.

## Not covered

- The drag gesture itself: `SortableList` and `sortablePositions.ts` are assumed to hand `saveOrder` the ids of the rows they were given, in the dropped order (`app/views/CategoryOrderView/__tests__/sortablePositions.test.ts` covers that).
- Save failures, rollback and superseded saves in `useSaveSidebarCategories` (`useCategoryOrder.test.tsx` covers those).
- A user-level `sidebarSectionsOrder` preference (it takes the same path as the admin setting), servers below 8.9.0 or without a license (stored categories are ignored there), more than two custom categories, stored lists that hold Teams, Discussions or Direct_Messages, duplicate stored ids, and omnichannel or unread sections in `buildRoomList` (`showUnread` and `isOmnichannelAgent` are off).
- Above 5 visible groups (only with `groupByType` on, where Chats is hidden), drags are sampled, not exhaustive.
