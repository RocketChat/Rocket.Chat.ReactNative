---- MODULE LoadMoreAfterClearCache ----
EXTENDS Integers, Sequences

Requests == {"r1", "r2"}
Answers == {"page", "emptyNextChunk"}
Stages == {"idle", "fetching", "queued", "wrote", "skipped", "aborted"}

VARIABLES
  loaderStored,
  loaderRemovals,
  queue,
  stage,
  answer,
  clearCacheTapped,
  resetDone,
  resyncQueued,
  otherQueued,
  storedWhenAnswered,
  storedAtWrite,
  wroteAfterLoaderGone,
  leftLoaderStored

vars == <<loaderStored, loaderRemovals, queue, stage, answer, clearCacheTapped, resetDone,
          resyncQueued, otherQueued, storedWhenAnswered, storedAtWrite, wroteAfterLoaderGone,
          leftLoaderStored>>

ghosts == <<storedWhenAnswered, storedAtWrite, wroteAfterLoaderGone, leftLoaderStored>>

Queued(w) == \E i \in DOMAIN queue : queue[i] = w

\* app/lib/methods/updateMessages.ts:54-57
IsLoaderGone(r) == ~loaderStored

\* app/lib/methods/updateMessages.ts:88-90, 225
DestroyLoader ==
  /\ loaderStored' = FALSE
  /\ loaderRemovals' = loaderRemovals + 1

Init ==
  /\ loaderStored = TRUE
  /\ loaderRemovals = 0
  /\ queue = <<>>
  /\ stage = [r \in Requests |-> "idle"]
  /\ answer = [r \in Requests |-> "page"]
  /\ clearCacheTapped = FALSE
  /\ resetDone = FALSE
  /\ resyncQueued = FALSE
  /\ otherQueued = FALSE
  /\ storedWhenAnswered = [r \in Requests |-> TRUE]
  /\ storedAtWrite = [r \in Requests |-> TRUE]
  /\ wroteAfterLoaderGone = [r \in Requests |-> FALSE]
  /\ leftLoaderStored = [r \in Requests |-> FALSE]

HistoryRequested(r) ==
  /\ stage[r] = "idle"
  /\ loaderStored                                  \* app/sagas/room.ts:36-40
  /\ stage' = [stage EXCEPT ![r] = "fetching"]
  /\ UNCHANGED <<loaderStored, loaderRemovals, queue, answer, clearCacheTapped, resetDone,
                 resyncQueued, otherQueued, ghosts>>

ServerAnswers(r, a) ==
  /\ stage[r] = "fetching"
  /\ stage' = [stage EXCEPT ![r] = "queued"]
  /\ answer' = [answer EXCEPT ![r] = a]
  /\ storedWhenAnswered' = [storedWhenAnswered EXCEPT ![r] = loaderStored]
  /\ queue' = Append(queue, r)                     \* app/lib/methods/updateMessages.ts:35
  /\ UNCHANGED <<loaderStored, loaderRemovals, clearCacheTapped, resetDone, resyncQueued,
                 otherQueued, storedAtWrite, wroteAfterLoaderGone, leftLoaderStored>>

ClearCacheStarts ==
  /\ ~clearCacheTapped
  /\ clearCacheTapped' = TRUE
  /\ queue' = Append(queue, "reset")               \* app/lib/methods/clearCache.ts:29
  /\ UNCHANGED <<loaderStored, loaderRemovals, stage, answer, resetDone, resyncQueued,
                 otherQueued, ghosts>>

OtherWriteQueued ==
  /\ ~otherQueued
  /\ otherQueued' = TRUE
  /\ queue' = Append(queue, "other")
  /\ UNCHANGED <<loaderStored, loaderRemovals, stage, answer, clearCacheTapped, resetDone,
                 resyncQueued, ghosts>>

RoomResyncQueued ==
  /\ resetDone
  /\ ~resyncQueued
  /\ resyncQueued' = TRUE
  /\ queue' = Append(queue, "resync")
  /\ UNCHANGED <<loaderStored, loaderRemovals, stage, answer, clearCacheTapped, resetDone,
                 otherQueued, ghosts>>

UnsafeResetDatabase ==
  /\ queue # <<>>
  /\ Head(queue) = "reset"
  \* node_modules/@nozbe/watermelondb/Database/index.js:360
  /\ stage' = [r \in Requests |-> IF \E i \in DOMAIN Tail(queue) : Tail(queue)[i] = r
                                   THEN "aborted" ELSE stage[r]]
  /\ queue' = <<>>
  /\ loaderStored' = FALSE
  /\ loaderRemovals' = 0
  /\ resetDone' = TRUE
  /\ UNCHANGED <<answer, clearCacheTapped, resyncQueued, otherQueued, ghosts>>

RoomResyncWrites(recreatesLoader) ==
  /\ queue # <<>>
  /\ Head(queue) = "resync"
  /\ queue' = Tail(queue)
  \* app/lib/methods/loadMessagesForRoom.ts:87-99, app/lib/methods/updateMessages.ts:105-115
  /\ IF recreatesLoader /\ ~loaderStored
       THEN /\ loaderStored' = TRUE
            /\ loaderRemovals' = 0
       ELSE UNCHANGED <<loaderStored, loaderRemovals>>
  /\ UNCHANGED <<stage, answer, clearCacheTapped, resetDone, resyncQueued, otherQueued, ghosts>>

OtherWriteRuns ==
  /\ queue # <<>>
  /\ Head(queue) = "other"
  /\ queue' = Tail(queue)
  \* app/lib/methods/updateMessages.ts:42, 71, 87
  /\ IF loaderStored
       THEN DestroyLoader
       ELSE UNCHANGED <<loaderStored, loaderRemovals>>
  /\ UNCHANGED <<stage, answer, clearCacheTapped, resetDone, resyncQueued, otherQueued, ghosts>>

UpdateMessages(r) ==
  /\ queue # <<>>
  /\ Head(queue) = r
  /\ queue' = Tail(queue)
  /\ storedAtWrite' = [storedAtWrite EXCEPT ![r] = loaderStored]
  /\ IF answer[r] = "emptyNextChunk"
       \* app/lib/methods/loadNextMessages.ts:26, app/lib/methods/updateMessages.ts:78-79
       THEN /\ IF loaderStored
                 THEN /\ DestroyLoader
                      /\ stage' = [stage EXCEPT ![r] = "wrote"]
                 ELSE /\ stage' = [stage EXCEPT ![r] = "skipped"]
                      /\ UNCHANGED <<loaderStored, loaderRemovals>>
            /\ UNCHANGED <<wroteAfterLoaderGone, leftLoaderStored>>
       ELSE IF IsLoaderGone(r)                     \* app/lib/methods/updateMessages.ts:54-55
       THEN /\ stage' = [stage EXCEPT ![r] = "skipped"]
            /\ UNCHANGED <<loaderStored, loaderRemovals, wroteAfterLoaderGone, leftLoaderStored>>
       \* app/lib/methods/updateMessages.ts:88-90
       ELSE /\ wroteAfterLoaderGone' = [wroteAfterLoaderGone EXCEPT ![r] = ~loaderStored]
            /\ DestroyLoader
            /\ leftLoaderStored' = [leftLoaderStored EXCEPT ![r] = loaderStored']
            /\ stage' = [stage EXCEPT ![r] = "wrote"]
  /\ UNCHANGED <<answer, clearCacheTapped, resetDone, resyncQueued, otherQueued, storedWhenAnswered>>

AllWritesSettled ==
  /\ queue = <<>>
  /\ \A r \in Requests : stage[r] \notin {"fetching", "queued"}

Done ==
  /\ AllWritesSettled
  /\ UNCHANGED vars

Next ==
  \/ \E r \in Requests : HistoryRequested(r)
  \/ \E r \in Requests, a \in Answers : ServerAnswers(r, a)
  \/ ClearCacheStarts
  \/ OtherWriteQueued
  \/ RoomResyncQueued
  \/ UnsafeResetDatabase
  \/ \E recreates \in BOOLEAN : RoomResyncWrites(recreates)
  \/ OtherWriteRuns
  \/ \E r \in Requests : UpdateMessages(r)
  \/ Done

Spec == Init /\ [][Next]_vars

\* A history request writes no messages once its load-more row is gone, whether Clear cache reset the database or another write destroyed the row.
LoaderGoneNeverWrites == \A r \in Requests : ~wroteAfterLoaderGone[r]

\* A history request whose load-more row is still stored writes its page and destroys the row, and no row is destroyed twice.
StoredLoaderWrittenOnce ==
  /\ loaderRemovals <= 1
  /\ \A r \in Requests :
       /\ (stage[r] = "skipped" => ~storedAtWrite[r])
       /\ (stage[r] = "wrote" => ~leftLoaderStored[r])
====
