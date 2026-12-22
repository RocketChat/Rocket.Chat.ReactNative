---
name: verify-composer-overlap
description: Checks that the row just above the floating composer stays there in a live Room, when the composer grows or shrinks at rest and while the keyboard moves the list. Runs a TLA+ model of RoomListAnchor correcting the offset on the main thread while JavaScript handles late events, then the real composer store, List, useKeepBottomOnResize and LegendList against a small native scroll view, then the real RoomListAnchorView on a real UIScrollView. Use when changing useKeepBottomOnResize, List's footer or maintainScrollAtEnd, ComposerStore's overlap, ComposerSlot, KeyboardSpacer, modules/room-list-anchor, or bumping @legendapp/list.
metadata:
  covers:
    - app/containers/MessageComposer/ComposerStore.tsx
    - app/containers/MessageComposer/hooks/useComposerCoveredHeight.ts
    - app/containers/MessageComposer/components/KeyboardSpacer.tsx
    - app/views/RoomView/List/components/List.tsx
    - app/views/RoomView/List/hooks/useKeepBottomOnResize.ts
    - modules/room-list-anchor/ios/RoomListAnchorView.swift
    - patches/@legendapp+list+3.9.3.patch
  check: '"$SKILL_DIR/check.sh"'
---

# Verify the bottom row above the floating composer

- **Property:** wherever a live Room is scrolled, the row just above the composer is still just above it once the composer, the keyboard and every pending event have settled. A scroll that runs meanwhile counts too: the list rests where that scroll left it.
- **Harm if broken:** the messages someone is reading jump, or the composer covers the last ones, and nothing moves them back.

## Run it

```bash
.claude/skills/verify-composer-overlap/check.sh
```

It needs `node_modules`, GNU `timeout` and Xcode, runs in about 5 seconds (up to 45 the first time) and stops at 60. It exits 0 only when every model and every real-code case pass, the controls break and the recorded runs follow the model. Read a model counterexample with `/statechart`.

- `model/BottomRow.tla`: three keyboard frames, one composer change, and JavaScript handling native events in order. `BottomRow.cfg` describes the current code: `RoomListAnchorView` moves the offset in the layout pass that applies the composer change. `AbsoluteControl.cfg` moves the correction back to a `scrollToOffset` from JavaScript, as the code once did, and must break the property.
- `model/FollowEnd.tla`: one new message that LegendList follows to the end and one composer change, in every order of the `scrollTo` command, the footer's layout event and LegendList sending the same target again or giving up. `FollowEnd.cfg` describes the current code: the footer's layout follows the end again only while a scroll to the end is running or iOS has not reported its offset. `FollowEndControl.cfg` ignores the footer's layout and must break.
- `harness/bottomRow.verify.tsx`: the real `ComposerProvider`, `List`, `useKeepBottomOnResize` and LegendList. `openRoom` holds the native side: the offset clamp of `RCTScrollViewComponentView.scrollTo`, the `RoomListAnchorView.layoutSubviews` arithmetic driven by the `enabled` and `coveredHeight` props that `List` really passes, and queues for events to JavaScript and commands to the main thread.

- `model/ScrollBeforeLayout.tla`: one cover change that may be undone, one page of older messages, one new message and any scroll to the end, in every order around the anchor's layout passes. `ScrollBeforeLayout.cfg` describes the current code, which undoes only what UIKit clamped. `ScrollBeforeLayoutAbsolute.cfg` writes back the offset from before the cover change, as the code once did, and `ScrollBeforeLayoutControl.cfg` ignores the clamp. Both must break.
- `harness/native`: compiles the real `RoomListAnchorView.swift` for Mac Catalyst against an empty `ExpoView` and runs 36 orders on a real `UIScrollView`. `NativeRoom.mount` applies one React Native transaction in its order: the `coveredHeight` prop, `contentSize`, then the offset for rows added above. Every run is recorded and must follow `ScrollBeforeLayout.cfg`; `DRIFT` means the Swift code and the model differ.

## What it guards

- **One owner.** In a live Room only the native anchor corrects the offset. A correction from JavaScript uses the scroll it last saw, so it undoes every keyboard frame it has not seen.
- **No following from the footer.** `maintainScrollAtEnd` keeps `footerLayout: false`. With it on, a shrinking composer puts a list that is slightly scrolled up inside LegendList's end threshold, and the list jumps to the newest message.

- **A followed message ends above the composer.** LegendList computes the end with the footer height it last heard. When the composer grows around that moment, the scroll lands one growth short, so the patched `updateFooterSize` in `patches/@legendapp+list+3.9.3.patch` follows again. It must not follow on `isFollowingEnd` alone, which is also true slightly above the end.
- **No scroll is erased.** A cover change and its layout pass are two steps on the main thread. A `scrollTo` or React Native's correction for older messages can run between them, and the layout pass must keep it. `RoomListAnchorView` may undo what UIKit clamped when the content shrank, nothing else. A `scrollTo` in between may miss the end by the cover change, because its target was computed before it.

## Real bug or modeling error?

The Swift arithmetic is copied into `openRoom` (`publishOverlap` and `resizeViewport`). When `RoomListAnchorView.layoutSubviews` changes, change those to match it, then check the change on a device: the jest harness cannot see UIKit. When it handles the clamp another way, set `Correction` in `ScrollBeforeLayout.cfg` to the variant the code follows, or the recorded runs report `DRIFT`. Do not loosen the property.

## Not covered

- Anchored windows (JavaScript corrects those, the native anchor is off), a composer change during a drag or a glide (the list skips it on purpose), Android and real frame timing.
- **Rotation.** On a width change the anchor returns early, so a list at the end can come to rest away from it. The code did this before the floating composer.
- **The presentation layer.** When the viewport height changes, `RoomListAnchorView` reads `list.layer.presentation()`. No layer is on screen here, so it is `nil`. Two layout passes with no screen commit in between would lose the first pass's cover correction; nothing in the app or React Native is known to cause that.
- **More than two cover changes before one layout pass, or a scroll to the end between a change and its reversal.** The model stops at one change and its reversal.
- **The overlap itself.** The harness publishes one number; how the layout events of the composer and the toolbar combine into it is not checked.
- **Runs recorded against `FollowEnd` and `BottomRow`.** The harness replays their orders on the real list, but does not check its runs against those two models.
- **LegendList's new-architecture paths.** jest runs it as on the old architecture.

Last confirmed to describe the code at commit `1d6b2caed6`.
