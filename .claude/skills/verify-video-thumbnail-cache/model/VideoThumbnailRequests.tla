---- MODULE VideoThumbnailRequests ----
EXTENDS Integers

CONSTANT Code2024

Requests == {"r1", "r2"}
MaxCalls == 3
MaxWrites == 3

NoVersion == [size |-> "none", mtime |-> -1]
None == [state |-> "none", version |-> NoVersion]
Pending == [state |-> "pending", version |-> NoVersion]
Ready == [state |-> "ready", version |-> NoVersion]
Skipped == [state |-> "skipped", version |-> NoVersion]
Failed(version) == [state |-> "failed", version |-> version]
Idle == [stage |-> "idle", generation |-> 0, previous |-> None, extracted |-> NoVersion, owed |-> FALSE]

VARIABLES
  videoKind,
  videoMtime,
  thumbnailOnDisk,
  cacheGeneration,
  entry,
  subscribersSeeReady,
  request,
  calls,
  extractions,
  oldGenerationExtracted,
  loadRejected,
  completeFileLeftWithoutThumbnail

vars == <<videoKind, videoMtime, thumbnailOnDisk, cacheGeneration, entry, subscribersSeeReady, request, calls,
          extractions, oldGenerationExtracted, loadRejected, completeFileLeftWithoutThumbnail>>

fileVars == <<videoKind, videoMtime, thumbnailOnDisk>>
historyVars == <<extractions, oldGenerationExtracted, loadRejected, completeFileLeftWithoutThumbnail>>

Init ==
  /\ videoKind \in {"absent", "partial", "encrypted", "complete"}
  /\ videoMtime = 0
  /\ thumbnailOnDisk \in BOOLEAN
  /\ thumbnailOnDisk => videoKind = "complete"
  /\ cacheGeneration = 0
  /\ entry = None
  /\ subscribersSeeReady = FALSE
  /\ request = [r \in Requests |-> Idle]
  /\ calls = 0
  /\ extractions = [m \in 0..MaxWrites |-> 0]
  /\ oldGenerationExtracted = FALSE
  /\ loadRejected = FALSE
  /\ completeFileLeftWithoutThumbnail = FALSE

\* app/lib/methods/videoThumbnail.ts:76-79
GetVideoVersion ==
  IF videoKind = "absent"
  THEN NoVersion
  ELSE [size |-> IF videoKind = "partial" THEN "partial" ELSE "full", mtime |-> videoMtime]

\* app/lib/methods/videoThumbnail.ts:81-82
IsSameVideoVersion(first, second) == first.size = second.size /\ first.mtime = second.mtime

\* app/lib/methods/videoThumbnail.ts:127-128
IsCurrentRequest(r) == request[r].generation = cacheGeneration

\* app/lib/methods/videoThumbnail.ts:26-29
SetEntry(settled) ==
  /\ entry' = settled
  /\ subscribersSeeReady' = (settled.state = "ready")

\* app/lib/methods/videoThumbnail.ts:135-139
Settle(r, settled) ==
  /\ IF settled.state \in {"ready", "failed"} /\ IsCurrentRequest(r)   \* app/lib/methods/videoThumbnail.ts:136
     THEN SetEntry(settled)
     ELSE UNCHANGED <<entry, subscribersSeeReady>>
  /\ request' = [request EXCEPT ![r] = Idle]

\* app/lib/methods/videoThumbnail.ts:131-134
OuterCatch(r) == IF request[r].previous.state = "failed" THEN request[r].previous ELSE Failed(NoVersion)

\* app/lib/methods/videoThumbnail.ts:131-139
RejectionCaught(r) ==
  /\ Settle(r, OuterCatch(r))
  /\ UNCHANGED loadRejected

\* app/lib/methods/videoThumbnail.ts:65
QueueRejection(r) == RejectionCaught(r)

\* app/lib/methods/videoThumbnail.ts:38-42
ResetVideoThumbnails ==
  /\ cacheGeneration' = cacheGeneration + 1
  /\ entry' = None
  /\ subscribersSeeReady' = FALSE

OwesCompleteFile == entry.state = "failed" /\ videoKind = "complete" /\ extractions[videoMtime] = 0

\* app/lib/methods/videoThumbnail.ts:123
ReturnsEarly == entry.state \in {"ready", "pending"}

\* app/lib/methods/videoThumbnail.ts:121-140
LoadVideoThumbnail ==
  IF ReturnsEarly
  THEN /\ completeFileLeftWithoutThumbnail' = (completeFileLeftWithoutThumbnail \/ OwesCompleteFile)
       /\ UNCHANGED <<entry, subscribersSeeReady, request, extractions, oldGenerationExtracted, loadRejected>>
  ELSE /\ \E free \in Requests : request[free].stage = "idle"
       /\ LET r == CHOOSE free \in Requests : request[free].stage = "idle"
          IN request' = [request EXCEPT ![r] =
                           [stage |-> IF entry.state = "failed" THEN "versionCheck" ELSE "diskCheck",   \* app/lib/methods/videoThumbnail.ts:102
                            generation |-> cacheGeneration,
                            previous |-> entry,
                            extracted |-> NoVersion,
                            owed |-> OwesCompleteFile]]
       /\ entry' = Pending
       /\ UNCHANGED <<subscribersSeeReady, historyVars>>

Extract2024 ==
  /\ extractions' = IF videoKind # "absent"
                    THEN [extractions EXCEPT ![videoMtime] = IF @ < 2 THEN @ + 1 ELSE 2]
                    ELSE extractions
  /\ UNCHANGED <<entry, subscribersSeeReady, request, oldGenerationExtracted, loadRejected, completeFileLeftWithoutThumbnail>>

ThumbnailEffectRuns ==
  /\ calls < MaxCalls
  /\ calls' = calls + 1
  /\ IF Code2024 THEN Extract2024 ELSE LoadVideoThumbnail
  /\ UNCHANGED <<fileVars, cacheGeneration>>

VersionCheckSettles(r, reads) ==
  /\ request[r].stage = "versionCheck"
  /\ IF ~reads
     THEN /\ RejectionCaught(r)
          /\ UNCHANGED completeFileLeftWithoutThumbnail
     ELSE IF request[r].previous.state = "failed" /\ IsSameVideoVersion(GetVideoVersion, request[r].previous.version)   \* app/lib/methods/videoThumbnail.ts:102
          THEN /\ Settle(r, request[r].previous)
               /\ completeFileLeftWithoutThumbnail' = (completeFileLeftWithoutThumbnail \/ (request[r].owed /\ IsCurrentRequest(r)))
               /\ UNCHANGED loadRejected
          ELSE /\ request' = [request EXCEPT ![r].stage = "diskCheck"]
               /\ UNCHANGED <<entry, subscribersSeeReady, loadRejected, completeFileLeftWithoutThumbnail>>
  /\ UNCHANGED <<fileVars, cacheGeneration, calls, extractions, oldGenerationExtracted>>

DiskCheckSettles(r, reads) ==
  /\ request[r].stage = "diskCheck"
  /\ IF ~reads
     THEN RejectionCaught(r)
     ELSE IF thumbnailOnDisk   \* app/lib/methods/videoThumbnail.ts:107
          THEN /\ Settle(r, Ready)
               /\ UNCHANGED loadRejected
          ELSE /\ request' = [request EXCEPT ![r].stage = "queued"]
               /\ UNCHANGED <<entry, subscribersSeeReady, loadRejected>>
  /\ UNCHANGED <<fileVars, cacheGeneration, calls, extractions, oldGenerationExtracted, completeFileLeftWithoutThumbnail>>

TaskStarts(r) ==
  /\ request[r].stage = "queued"
  /\ IF IsCurrentRequest(r)   \* app/lib/methods/videoThumbnail.ts:111
     THEN /\ request' = [request EXCEPT ![r].stage = "versionRead"]
          /\ UNCHANGED <<entry, subscribersSeeReady>>
     ELSE Settle(r, Skipped)
  /\ UNCHANGED <<fileVars, cacheGeneration, calls, historyVars>>

VersionReadSettles(r, reads) ==
  /\ request[r].stage = "versionRead"
  /\ IF ~reads
     THEN /\ QueueRejection(r)
          /\ UNCHANGED <<extractions, oldGenerationExtracted>>
     ELSE /\ request' = [request EXCEPT ![r].stage = "extracting",
                                        ![r].extracted = GetVideoVersion,
                                        ![r].owed = @ /\ videoKind # "complete"]
          /\ extractions' = IF IsCurrentRequest(r) /\ videoKind # "absent"
                            THEN [extractions EXCEPT ![videoMtime] = IF @ < 2 THEN @ + 1 ELSE 2]
                            ELSE extractions
          /\ oldGenerationExtracted' = (oldGenerationExtracted \/ ~IsCurrentRequest(r))
          /\ UNCHANGED <<entry, subscribersSeeReady, loadRejected>>
  /\ UNCHANGED <<fileVars, cacheGeneration, calls, completeFileLeftWithoutThumbnail>>

ExtractionFinishes(r, saved) ==
  /\ request[r].stage = "extracting"
  /\ saved => request[r].extracted # NoVersion
  /\ IF saved
     THEN /\ thumbnailOnDisk' = TRUE
          /\ request' = [request EXCEPT ![r].stage = "saved"]
          /\ UNCHANGED <<entry, subscribersSeeReady>>
     ELSE /\ Settle(r, Failed(request[r].extracted))   \* app/lib/methods/videoThumbnail.ts:92
          /\ UNCHANGED thumbnailOnDisk
  /\ UNCHANGED <<videoKind, videoMtime, cacheGeneration, calls, historyVars>>

SavedSettles(r) ==
  /\ request[r].stage = "saved"
  /\ Settle(r, Ready)
  /\ UNCHANGED <<fileVars, cacheGeneration, calls, historyVars>>

\* app/lib/methods/clearCache.ts:44-46
MediaCacheCleared ==
  /\ cacheGeneration = 0
  /\ videoKind' = "absent"
  /\ thumbnailOnDisk' = FALSE
  /\ ResetVideoThumbnails
  /\ UNCHANGED <<videoMtime, request, calls, historyVars>>

\* app/lib/methods/handleMediaDownload.ts:284-287, app/containers/message/hooks/useMediaAutoDownload.tsx:158-160
DownloadStarts ==
  /\ videoKind \in {"absent", "partial"}
  /\ videoMtime < MaxWrites
  /\ videoKind' = "partial"
  /\ videoMtime' = videoMtime + 1
  /\ UNCHANGED <<thumbnailOnDisk, cacheGeneration, entry, subscribersSeeReady, request, calls, historyVars>>

\* app/lib/methods/handleMediaDownload.ts:287-294
DownloadFinishes ==
  /\ videoKind = "partial"
  /\ videoMtime < MaxWrites
  /\ videoKind' \in {"encrypted", "complete"}
  /\ videoMtime' = videoMtime + 1
  /\ UNCHANGED <<thumbnailOnDisk, cacheGeneration, entry, subscribersSeeReady, request, calls, historyVars>>

\* app/lib/methods/handleMediaDownload.ts:293-295
FileDecrypted ==
  /\ videoKind = "encrypted"
  /\ videoMtime < MaxWrites
  /\ videoKind' = "complete"
  /\ videoMtime' = videoMtime + 1
  /\ UNCHANGED <<thumbnailOnDisk, cacheGeneration, entry, subscribersSeeReady, request, calls, historyVars>>

Done ==
  /\ \A r \in Requests : request[r].stage = "idle"
  /\ UNCHANGED vars

Next ==
  \/ ThumbnailEffectRuns
  \/ \E r \in Requests, reads \in BOOLEAN : VersionCheckSettles(r, reads)
  \/ \E r \in Requests, reads \in BOOLEAN : DiskCheckSettles(r, reads)
  \/ \E r \in Requests : TaskStarts(r)
  \/ \E r \in Requests, reads \in BOOLEAN : VersionReadSettles(r, reads)
  \/ \E r \in Requests, saved \in BOOLEAN : ExtractionFinishes(r, saved)
  \/ \E r \in Requests : SavedSettles(r)
  \/ MediaCacheCleared
  \/ DownloadStarts
  \/ DownloadFinishes
  \/ FileDecrypted
  \/ Done

Spec ==
  /\ Init
  /\ [][Next]_vars
  /\ WF_vars(\E r \in Requests, reads \in BOOLEAN : VersionCheckSettles(r, reads))
  /\ WF_vars(\E r \in Requests, reads \in BOOLEAN : DiskCheckSettles(r, reads))
  /\ WF_vars(\E r \in Requests : TaskStarts(r))
  /\ WF_vars(\E r \in Requests, reads \in BOOLEAN : VersionReadSettles(r, reads))
  /\ WF_vars(\E r \in Requests, saved \in BOOLEAN : ExtractionFinishes(r, saved))
  /\ WF_vars(\E r \in Requests : SavedSettles(r))

\* A request from the current cache generation extracts a frame at most once per version of the video file.
oneExtractionPerVideoVersion == \A m \in 0..MaxWrites : extractions[m] <= 1

\* A request started before Clear cache never starts a frame extraction.
oldGenerationNeverExtracts == ~oldGenerationExtracted

\* The promise loadVideoThumbnail returns never rejects; a failure settles the entry as failed.
loadNeverRejects == ~loadRejected

\* Whenever a request settles the entry, subscribers are notified, so what they read matches the entry.
subscribersNotifiedOnSettle == subscribersSeeReady = (entry.state = "ready")

\* A message shows a video thumbnail only when the thumbnail file is on disk, also after Clear cache deleted it.
shownThumbnailIsOnDisk == entry.state = "ready" => thumbnailOnDisk

\* A message that mounts with the complete video after its thumbnail failed on an older file gets a frame extracted from the complete file, unless its own read fails.
completedVideoGetsThumbnail == ~completeFileLeftWithoutThumbnail

\* Every pending thumbnail settles eventually, unless Clear cache clears it first.
pendingEntrySettles == (entry.state = "pending") ~> (entry.state # "pending")
====
