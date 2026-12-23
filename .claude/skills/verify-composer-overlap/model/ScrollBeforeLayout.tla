---- MODULE ScrollBeforeLayout ----
EXTENDS Integers

\* "clampOnly": the layout pass adds the growth to the current offset and undoes only what UIKit clamped off it, what
\*   RoomListAnchorView does.
\* "absolute": the layout pass writes back the offset from before the cover change plus the growth, a control that
\*   must break.
\* "none": the layout pass adds the growth to the current offset, a control that must break.
CONSTANTS Correction, Viewport, Rows, Cover, Resize, Older, Newer, Distances

NotCaptured == -1

VARIABLES
  offset,       \* contentOffset.y of the native list
  rows,         \* height of every row
  cover,        \* footer height under the floating composer, and RoomListAnchor's coveredHeight
  laidOut,      \* anchoredCover in RoomListAnchorView, the cover of the last layout pass
  captured,     \* the offset before the cover change, only used by "absolute"
  clamped,      \* offsetClampedByCover in RoomListAnchorView, what UIKit took off the offset since the last layout pass
  layoutDue,    \* setNeedsLayout was called and layoutSubviews has not run
  scrolled,     \* a scrollTo ran between a cover change and its layout pass
  undone,       \* the cover change was undone before its layout pass, only bounds the run
  fromEnd       \* how far above the end the reader, or the last scrollTo, left the list

vars == <<offset, rows, cover, laidOut, captured, clamped, layoutDue, scrolled, undone, fromEnd>>

Min(a, b) == IF a < b THEN a ELSE b
Max(a, b) == IF a > b THEN a ELSE b
Size(n) == IF n < 0 THEN -n ELSE n
End == rows + cover - Viewport

Init ==
  /\ rows = Rows
  /\ cover = Cover
  /\ laidOut = Cover
  /\ captured = NotCaptured
  /\ clamped = 0
  /\ layoutDue = FALSE
  /\ scrolled = FALSE
  /\ undone = FALSE
  /\ fromEnd \in Distances
  /\ offset = End - fromEnd

\* One React Native mounting transaction, a single run on the main thread (RCTMountingManager.mm performTransaction):
\* the coveredHeight prop of the parent, then contentSize, where UIKit clamps the offset at once, then
\* RCTScrollViewComponentView.mm _adjustForMaintainVisibleContentPosition adds the height of rows added above.
\* The first three conditions only bound the run: one cover change that may be undone, one page of older messages, one new message.
Mount(growth, older, newer) ==
  /\ growth # 0 => (cover = Cover /\ ~undone) \/ (cover # laidOut /\ cover + growth = Cover /\ ~scrolled)
  /\ older > 0 => rows \in {Rows, Rows + Newer}
  /\ newer > 0 => rows \in {Rows, Rows + Older}
  /\ growth # 0 \/ older > 0 \/ newer > 0
  /\ cover' = cover + growth
  /\ rows' = rows + older + newer
  /\ undone' = (undone \/ (growth # 0 /\ cover # Cover))
  /\ captured' = IF growth # 0 /\ captured = NotCaptured THEN offset ELSE captured
  /\ LET kept == Min(offset, rows' + cover' - Viewport)
     IN /\ clamped' = IF cover' # laidOut THEN clamped + offset - kept ELSE clamped
        /\ offset' = kept + older
  /\ layoutDue' = TRUE
  /\ fromEnd' = fromEnd + newer
  /\ UNCHANGED <<laidOut, scrolled>>

\* LegendList follows a new message with scrollTo. RCTMountingManager.mm dispatchCommand hops to the main queue, so
\* it can run after a mounting transaction and before Core Animation lays the anchor out.
ScrollToEnd ==
  /\ offset # End
  /\ offset' = End
  /\ fromEnd' = 0
  /\ scrolled' = (scrolled \/ cover # laidOut \/ (layoutDue /\ undone))
  /\ UNCHANGED <<rows, cover, laidOut, captured, clamped, layoutDue, undone>>

\* RoomListAnchorView.layoutSubviews, at an unchanged viewport.
Layout ==
  /\ layoutDue
  /\ LET growth == cover - laidOut
         before ==
           CASE Correction = "absolute" -> IF captured = NotCaptured THEN offset ELSE captured
             [] Correction = "clampOnly" -> offset + clamped
             [] Correction = "none" -> offset
     IN offset' = IF growth = 0 /\ (clamped = 0 \/ Correction # "clampOnly") THEN offset ELSE Min(Max(before + growth, 0), End)
  /\ laidOut' = cover
  /\ captured' = NotCaptured
  /\ clamped' = 0
  /\ layoutDue' = FALSE
  /\ UNCHANGED <<rows, cover, scrolled, undone, fromEnd>>

Done == ~layoutDue /\ UNCHANGED vars

Next ==
  \/ \E growth \in {-Resize, 0, Resize}, older \in {0, Older}, newer \in {0, Newer} : Mount(growth, older, newer)
  \/ ScrollToEnd
  \/ Layout
  \/ Done

Spec == Init /\ [][Next]_vars

\* A scroll that ran between a cover change and its layout pass still counts: the list rests where that scroll left it.
\* A scrollTo that ran in between may miss by the cover change, even one that is undone, since it could not know about it.
ScrollBeforeLayoutKept ==
  ~layoutDue => Size(End - offset - fromEnd) <= (IF scrolled THEN Resize ELSE 0)
====
