---- MODULE BottomRow ----
EXTENDS Integers, Sequences

\* "native": RoomListAnchorView moves the offset in the layout pass that applies the growth, what the code does.
\* "absolute": JavaScript calls scrollToOffset(scroll it last saw + growth), a control that must break.
CONSTANTS Correction, KeyboardFrames, Growth

VARIABLES
  offset,      \* contentOffset.y of the native list, from its start
  viewport,    \* height of the native list, from its start
  cover,       \* footer height committed under the floating composer
  framesLeft,  \* keyboard animation frames still to come
  composer,    \* "resting" or "committed"
  scroll,      \* state.scroll in LegendList
  events,      \* native events JavaScript has not handled
  commands     \* scrollTo commands the main thread has not run

vars == <<offset, viewport, cover, framesLeft, composer, scroll, events, commands>>

Init ==
  /\ offset = 0
  /\ viewport = 0
  /\ cover = 0
  /\ framesLeft = KeyboardFrames
  /\ composer = "resting"
  /\ scroll = 0
  /\ events = <<>>
  /\ commands = <<>>

\* KeyboardSpacer resizes the list on the UI thread, and RoomListAnchorView.layoutSubviews
\* moves contentOffset in the same layout pass; the scroll event follows.
KeyboardFrame ==
  /\ framesLeft > 0
  /\ framesLeft' = framesLeft - 1
  /\ viewport' = viewport + 1
  /\ offset' = offset - 1
  /\ events' = Append(events, [kind |-> "scroll", to |-> offset - 1])
  /\ UNCHANGED <<cover, composer, scroll, commands>>

\* ComposerSlot publishes the overlap; List commits a taller footer and RoomListAnchor's coveredHeight together.
ComposerGrows ==
  /\ composer = "resting"
  /\ composer' = "committed"
  /\ cover' = cover + Growth
  /\ IF Correction = "native"
     THEN /\ offset' = offset + Growth
          /\ events' = Append(events, [kind |-> "scroll", to |-> offset + Growth])
     ELSE /\ events' = Append(events, [kind |-> "footer", to |-> 0])
          /\ UNCHANGED offset
  /\ UNCHANGED <<viewport, framesLeft, scroll, commands>>

\* A scroll event sets state.scroll. In the control, a footer event reads state.scroll and calls
\* scrollToOffset; LegendList sets state.scroll to the target at once.
JavaScriptHandlesEvent ==
  /\ events # <<>>
  /\ events' = Tail(events)
  /\ IF Head(events).kind = "scroll"
     THEN /\ scroll' = Head(events).to
          /\ UNCHANGED commands
     ELSE /\ scroll' = scroll + Growth
          /\ commands' = Append(commands, scroll + Growth)
  /\ UNCHANGED <<offset, viewport, cover, framesLeft, composer>>

\* RCTMountingManager.mm dispatchCommand hops to the main queue, then setContentOffset.
MainThreadRunsScrollTo ==
  /\ commands # <<>>
  /\ commands' = Tail(commands)
  /\ offset' = Head(commands)
  /\ events' = Append(events, [kind |-> "scroll", to |-> offset'])
  /\ UNCHANGED <<viewport, cover, framesLeft, composer, scroll>>

Settled ==
  /\ framesLeft = 0
  /\ composer = "committed"
  /\ events = <<>>
  /\ commands = <<>>

Done == Settled /\ UNCHANGED vars

Next ==
  \/ KeyboardFrame
  \/ ComposerGrows
  \/ JavaScriptHandlesEvent
  \/ MainThreadRunsScrollTo
  \/ Done

Spec == Init /\ [][Next]_vars

\* Once everything settles, the row that sat just above the composer still sits just above it.
BottomRowStays == Settled => offset + viewport - cover = 0
====
