---- MODULE VideoThumbnailQueue ----
EXTENDS Integers, Sequences, FiniteSets

CONSTANT Code2024

Tasks == {"t1", "t2", "t3"}

VARIABLES stage, promise, onScreen, waitingExtractions, isExtracting, startedOffScreenOverOnScreen

vars == <<stage, promise, onScreen, waitingExtractions, isExtracting, startedOffScreenOverOnScreen>>

Init ==
  /\ stage = [t \in Tasks |-> "idle"]
  /\ promise = [t \in Tasks |-> "pending"]
  /\ onScreen \in [Tasks -> BOOLEAN]
  /\ waitingExtractions = <<>>
  /\ isExtracting = FALSE
  /\ startedOffScreenOverOnScreen = FALSE

IsWaiting(t) == \E i \in 1..Len(waitingExtractions) : waitingExtractions[i] = t

\* app/containers/message/hooks/useVideoThumbnail.ts:13, app/lib/methods/messagesOnScreen.ts:10-11
IsOnScreen(t) == onScreen[t]

\* app/lib/methods/videoThumbnail.ts:46-53
FindNextExtractionIndex(queue) ==
  LET onScreenIndexes == {i \in 1..Len(queue) : IsOnScreen(queue[i])}   \* app/lib/methods/videoThumbnail.ts:48
  IN IF onScreenIndexes # {}
     THEN CHOOSE i \in onScreenIndexes : \A j \in onScreenIndexes : j <= i
     ELSE Len(queue)

RemoveAt(queue, i) == SubSeq(queue, 1, i - 1) \o SubSeq(queue, i + 1, Len(queue))

\* app/lib/methods/videoThumbnail.ts:55-59
StartNextExtraction(queue, stages) ==
  IF queue = <<>>
  THEN /\ waitingExtractions' = queue
       /\ isExtracting' = FALSE   \* app/lib/methods/videoThumbnail.ts:57
       /\ stage' = stages
       /\ UNCHANGED startedOffScreenOverOnScreen
  ELSE LET next == queue[FindNextExtractionIndex(queue)]
       IN /\ waitingExtractions' = RemoveAt(queue, FindNextExtractionIndex(queue))
          /\ isExtracting' = TRUE
          /\ stage' = [stages EXCEPT ![next] = "running"]
          /\ startedOffScreenOverOnScreen' =
               (startedOffScreenOverOnScreen \/ (~onScreen[next] /\ \E i \in 1..Len(queue) : onScreen[queue[i]]))

\* app/lib/methods/videoThumbnail.ts:61-72
RunOnScreenFirst(t) ==
  /\ stage[t] = "idle"
  /\ IF Code2024
     THEN /\ stage' = [stage EXCEPT ![t] = "running"]
          /\ UNCHANGED <<waitingExtractions, isExtracting, startedOffScreenOverOnScreen>>
     ELSE LET queue == Append(waitingExtractions, t)
              stages == [stage EXCEPT ![t] = "waiting"]
          IN IF ~isExtracting   \* app/lib/methods/videoThumbnail.ts:69
             THEN StartNextExtraction(queue, stages)
             ELSE /\ waitingExtractions' = queue
                  /\ stage' = stages
                  /\ UNCHANGED <<isExtracting, startedOffScreenOverOnScreen>>
  /\ UNCHANGED <<promise, onScreen>>

\* app/lib/methods/videoThumbnail.ts:65
TaskSettles(t, rejects) ==
  /\ stage[t] = "running"
  /\ promise' = [promise EXCEPT ![t] = IF rejects THEN "rejected" ELSE "resolved"]
  /\ StartNextExtraction(waitingExtractions, [stage EXCEPT ![t] = IF rejects THEN "taskRejected" ELSE "taskResolved"])
  /\ UNCHANGED onScreen

\* app/views/RoomView/List/hooks/useMessagesOnScreen.ts:16-22
MessageScrollsOnOrOffScreen(t) ==
  /\ IsWaiting(t)
  /\ onScreen' = [onScreen EXCEPT ![t] = ~@]
  /\ UNCHANGED <<stage, promise, waitingExtractions, isExtracting, startedOffScreenOverOnScreen>>

Done ==
  /\ waitingExtractions = <<>>
  /\ \A t \in Tasks : stage[t] # "running"
  /\ UNCHANGED vars

Next ==
  \/ \E t \in Tasks : RunOnScreenFirst(t)
  \/ \E t \in Tasks, rejects \in BOOLEAN : TaskSettles(t, rejects)
  \/ \E t \in Tasks : MessageScrollsOnOrOffScreen(t)
  \/ Done

\* At most one frame extraction runs at a time.
oneExtractionAtATime == Cardinality({t \in Tasks : stage[t] = "running"}) <= 1

\* While a request waits in the queue, another extraction is running, so every waiting request is reached.
queueNeverStalls == waitingExtractions # <<>> => \E t \in Tasks : stage[t] = "running"

\* When an extraction is taken from the queue while a waiting message is on screen, the one taken is on screen.
extractsOnScreenFirst == ~startedOffScreenOverOnScreen

\* A thumbnail fails only because its own extraction failed, never because an earlier one did.
failsOnlyOnOwnError == \A t \in Tasks : promise[t] = "rejected" => stage[t] = "taskRejected"
====
