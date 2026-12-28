---- MODULE FollowEnd ----
EXTENDS Integers, Sequences

\* What a footer layout event does to a list that follows the end:
\* "whileScrolling": it follows again when a scroll to the end has not finished, or iOS has not reported the
\*   offset it asked for, what the code does (patches/@legendapp+list, updateFooterSize).
\* "never": it does nothing, a control that must break.
CONSTANTS FooterFollows, Row, Cover, Resize

NoTarget == -1

VARIABLES
  offset,       \* contentOffset.y of the native list
  rows,         \* height of every row, the same in JavaScript and on the main thread
  cover,        \* footer height committed under the floating composer
  knownCover,   \* footerSize in LegendList, as of the last footer layout event it handled
  scroll,       \* state.scroll in LegendList
  nativeScroll, \* state.lastNativeScroll in LegendList, the last offset a scroll event reported
  target,       \* state.scrollingTo in LegendList, computed once with the footer it knew
  retried,      \* LegendList sent the same target again
  arrived,      \* the new message arrived
  events,       \* native events JavaScript has not handled
  commands      \* scrollTo commands the main thread has not run

vars == <<offset, rows, cover, knownCover, scroll, nativeScroll, target, retried, arrived, events, commands>>

Min(a, b) == IF a < b THEN a ELSE b
End == rows + cover

Init ==
  /\ rows = Row
  /\ cover = Cover
  /\ knownCover = Cover
  /\ offset = End
  /\ scroll = End
  /\ nativeScroll = End
  /\ target = NoTarget
  /\ retried = FALSE
  /\ arrived = FALSE
  /\ events = <<>>
  /\ commands = <<>>

\* dataChange follows the end (List.tsx:25): doMaintainScrollAtEnd calls scrollToEnd with the footer it knows,
\* @legendapp/list react-native.js scrollToEnd. arrived only bounds the run to one message.
MessageArrives ==
  /\ ~arrived
  /\ arrived' = TRUE
  /\ rows' = rows + Row
  /\ target' = rows' + knownCover
  /\ scroll' = target'
  /\ commands' = Append(commands, target')
  /\ UNCHANGED <<offset, cover, knownCover, nativeScroll, retried, events>>

\* List commits a new footer height and RoomListAnchorView.layoutSubviews moves the offset by the same growth.
\* The footer's onLayout reaches JavaScript later. cover = Cover only bounds the run to one change.
ComposerChanges(growth) ==
  /\ cover = Cover
  /\ cover' = cover + growth
  /\ offset' = Min(offset + growth, rows + cover')
  /\ events' = events \o <<[kind |-> "footer", to |-> cover'], [kind |-> "scroll", to |-> offset']>>
  /\ UNCHANGED <<rows, knownCover, scroll, nativeScroll, target, retried, arrived, commands>>

\* RCTScrollViewComponentView.mm scrollTo clamps to the content it has.
MainThreadRunsScrollTo ==
  /\ commands # <<>>
  /\ commands' = Tail(commands)
  /\ offset' = Min(Head(commands), End)
  /\ events' = Append(events, [kind |-> "scroll", to |-> offset'])
  /\ UNCHANGED <<rows, cover, knownCover, scroll, nativeScroll, target, retried, arrived>>

JavaScriptHandlesEvent ==
  /\ events # <<>>
  /\ LET event == Head(events)
         follows == event.kind = "footer" /\ FooterFollows = "whileScrolling" /\ (target # NoTarget \/ scroll # nativeScroll)
     IN /\ knownCover' = IF event.kind = "footer" THEN event.to ELSE knownCover
        /\ target' = IF follows THEN rows + event.to ELSE target
        /\ scroll' = IF event.kind = "scroll" THEN event.to ELSE scroll
        /\ nativeScroll' = IF event.kind = "scroll" THEN event.to ELSE nativeScroll
        /\ commands' = IF follows THEN Append(commands, target') ELSE commands
  /\ events' = Tail(events)
  /\ UNCHANGED <<offset, rows, cover, retried, arrived>>

\* @legendapp/list react-native.js checkFinishedScrollFallback: the scroll is over at its target; otherwise LegendList
\* sends the target again, still computed with the footer it knew at the first request. retried bounds this to once.
LegendListChecksScroll ==
  /\ target # NoTarget
  /\ IF scroll = target \/ retried
     THEN /\ target' = NoTarget
          /\ UNCHANGED <<retried, commands>>
     ELSE /\ retried' = TRUE
          /\ commands' = Append(commands, target)
          /\ UNCHANGED target
  /\ UNCHANGED <<offset, rows, cover, knownCover, scroll, nativeScroll, arrived, events>>

Settled ==
  /\ arrived
  /\ cover # Cover
  /\ events = <<>>
  /\ commands = <<>>
  /\ target = NoTarget

Done == Settled /\ UNCHANGED vars

Next ==
  \/ MessageArrives
  \/ \E growth \in {-Resize, Resize} : ComposerChanges(growth)
  \/ MainThreadRunsScrollTo
  \/ JavaScriptHandlesEvent
  \/ LegendListChecksScroll
  \/ Done

Spec == Init /\ [][Next]_vars

\* A list that follows the end shows the whole last message above the composer once everything settles.
LastMessageAboveComposer == Settled => offset = End
====
