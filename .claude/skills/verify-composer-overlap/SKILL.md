---
name: verify-composer-overlap
description: Checks that the row just above the floating composer stays there in a live Room, when the composer grows or shrinks at rest and while the keyboard moves the list. Runs a TLA+ model of RoomListAnchor correcting the offset on the main thread while JavaScript handles late events, then the real composer store, List, useKeepBottomOnResize and LegendList against a small native scroll view. Use when changing useKeepBottomOnResize, List's footer or maintainScrollAtEnd, ComposerStore's overlap, ComposerSlot, KeyboardSpacer, modules/room-list-anchor, or bumping @legendapp/list.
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

- **Property:** wherever a live Room is scrolled, the row just above the composer is still just above it once the composer, the keyboard and every pending event have settled.
- **Harm if broken:** the messages someone is reading jump, or the composer covers the last ones, and nothing moves them back.

## Run it

```bash
.claude/skills/verify-composer-overlap/check.sh
```

It needs `node_modules` and GNU `timeout`, runs in about 5 seconds and stops at 60. It exits 0 only when the model and every harness case pass and the control breaks. Read a model counterexample with `/statechart`.

- `model/BottomRow.tla`: three keyboard frames, one composer change, and JavaScript handling native events in order. `BottomRow.cfg` describes the current code: `RoomListAnchorView` moves the offset in the layout pass that applies the composer change. `AbsoluteControl.cfg` moves the correction back to a `scrollToOffset` from JavaScript, as the code once did, and must break the property.
- `harness/bottomRow.verify.tsx`: the real `ComposerProvider`, `List`, `useKeepBottomOnResize` and LegendList. `openRoom` holds the native side: the offset clamp of `RCTScrollViewComponentView.scrollTo`, the `RoomListAnchorView.layoutSubviews` arithmetic driven by the `enabled` and `coveredHeight` props that `List` really passes, and queues for events to JavaScript and commands to the main thread.

## What it guards

- **One owner.** In a live Room only the native anchor corrects the offset. A correction from JavaScript uses the scroll it last saw, so it undoes every keyboard frame it has not seen.
- **No following from the footer.** `maintainScrollAtEnd` keeps `footerLayout: false`. With it on, a shrinking composer puts a list that is slightly scrolled up inside LegendList's end threshold, and the list jumps to the newest message.

## Real bug or modeling error?

The Swift arithmetic is copied into `openRoom` (`publishOverlap` and `resizeViewport`). When `RoomListAnchorView.layoutSubviews` changes, change those to match it, then check the change on a device: this check cannot see UIKit. Do not loosen the property.

## Not covered

Anchored windows (JavaScript corrects those, the native anchor is off), the Swift code itself, a composer change during a drag or a glide (the list skips it on purpose), Android, real frame timing, and how layout events for the composer and the toolbar are combined into the overlap.

Last confirmed to describe the code at commit `b20c7bbf58`.
