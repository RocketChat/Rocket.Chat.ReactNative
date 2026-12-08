---- MODULE VideoThumbnailSource ----
EXTENDS Integers

CONSTANT Code2024

VARIABLES
  status,
  listening,
  overrideLink,
  overrideDecrypted,
  propLocal,
  propEncrypted,
  dbLocal,
  dbEncrypted,
  playable,
  documentDirectory,
  fileOnDisk,
  downloading,
  requestedIneligible

vars == <<status, listening, overrideLink, overrideDecrypted, propLocal, propEncrypted, dbLocal, dbEncrypted,
          playable, documentDirectory, fileOnDisk, downloading, requestedIneligible>>

Init ==
  /\ status = "to-download"
  /\ listening = FALSE
  /\ overrideLink = FALSE
  /\ overrideDecrypted = FALSE
  /\ dbLocal \in BOOLEAN
  /\ dbEncrypted \in BOOLEAN
  /\ propLocal = dbLocal
  /\ propEncrypted = dbEncrypted
  /\ playable \in BOOLEAN
  /\ documentDirectory \in BOOLEAN
  /\ dbLocal => documentDirectory
  /\ fileOnDisk \in BOOLEAN
  /\ downloading \in {"none", "elsewhere"}
  /\ requestedIneligible = FALSE

\* app/containers/message/hooks/useMediaAutoDownload.tsx:84, app/lib/methods/handleMediaDownload.ts:132-139
TitleLinkInDocumentDirectory == IF overrideLink THEN documentDirectory ELSE propLocal

\* app/containers/message/hooks/useMediaAutoDownload.tsx:93
IsEncrypted == propEncrypted /\ ~overrideDecrypted

\* app/containers/message/components/Attachments/Video.tsx:27-28
IsPlayable == playable

\* app/containers/message/components/Attachments/Video.tsx:30-36
GetThumbnailSource ==
  /\ documentDirectory /\ TitleLinkInDocumentDirectory   \* app/containers/message/components/Attachments/Video.tsx:32
  /\ status = "downloaded"   \* app/containers/message/components/Attachments/Video.tsx:35
  /\ ~IsEncrypted   \* app/containers/message/components/Attachments/Video.tsx:35
  /\ IsPlayable   \* app/containers/message/components/Attachments/Video.tsx:35

IsEligible == fileOnDisk /\ ~IsEncrypted /\ TitleLinkInDocumentDirectory /\ playable

\* app/containers/message/hooks/useVideoThumbnail.ts:11-15
ThumbnailEffectRuns ==
  /\ IF Code2024 \/ GetThumbnailSource
     THEN requestedIneligible' = (requestedIneligible \/ ~IsEligible)
     ELSE UNCHANGED requestedIneligible
  /\ UNCHANGED <<status, listening, overrideLink, overrideDecrypted, propLocal, propEncrypted, dbLocal, dbEncrypted,
                 playable, documentDirectory, fileOnDisk, downloading>>

\* app/containers/message/hooks/useMediaAutoDownload.tsx:155-173
MessageMounts ==
  /\ propLocal' = dbLocal
  /\ propEncrypted' = dbEncrypted
  /\ overrideDecrypted' = FALSE
  /\ IF fileOnDisk   \* app/containers/message/hooks/useMediaAutoDownload.tsx:158-160
     THEN /\ IF ~dbEncrypted   \* app/containers/message/hooks/useMediaAutoDownload.tsx:145
             THEN status' = "downloaded" /\ overrideLink' = TRUE
             ELSE status' = "to-download" /\ overrideLink' = FALSE
          /\ listening' = FALSE
          /\ downloading' = IF downloading = "thisMount" THEN "elsewhere" ELSE downloading
          /\ UNCHANGED fileOnDisk
     ELSE /\ overrideLink' = FALSE
          /\ IF downloading # "none"   \* app/containers/message/hooks/useMediaAutoDownload.tsx:162
             THEN /\ status' = "loading"
                  /\ listening' = TRUE
                  /\ downloading' = IF downloading = "thisMount" THEN "elsewhere" ELSE downloading
                  /\ UNCHANGED fileOnDisk
             ELSE /\ listening' = FALSE
                  /\ \/ /\ status' = "to-download"
                        /\ UNCHANGED <<downloading, fileOnDisk>>
                     \/ /\ status' = "loading"
                        /\ downloading' = "thisMount"
                        /\ fileOnDisk' \in {fileOnDisk, TRUE}
  /\ UNCHANGED <<dbLocal, dbEncrypted, playable, documentDirectory, requestedIneligible>>

\* app/containers/message/hooks/useMediaAutoDownload.tsx:186-188, app/containers/message/components/Attachments/Video.tsx:155
TapStartsDownload ==
  /\ IsPlayable
  /\ status = "to-download"
  /\ status' = "loading"
  /\ downloading' = "thisMount"
  /\ fileOnDisk' \in {fileOnDisk, TRUE}
  /\ UNCHANGED <<listening, overrideLink, overrideDecrypted, propLocal, propEncrypted, dbLocal, dbEncrypted,
                 playable, documentDirectory, requestedIneligible>>

\* app/containers/message/hooks/useMediaAutoDownload.tsx:181-184, app/lib/methods/handleMediaDownload.ts:192-201
TapCancelsDownload ==
  /\ IsPlayable
  /\ status = "loading"
  /\ status' = "to-download"
  /\ downloading' = "none"
  /\ UNCHANGED <<listening, overrideLink, overrideDecrypted, propLocal, propEncrypted, dbLocal, dbEncrypted,
                 playable, documentDirectory, fileOnDisk, requestedIneligible>>

\* app/containers/message/hooks/useMediaAutoDownload.tsx:123-125
DownloadFails ==
  /\ downloading # "none"
  /\ downloading' = "none"
  /\ status' = IF downloading = "thisMount" THEN "to-download" ELSE status
  /\ UNCHANGED <<listening, overrideLink, overrideDecrypted, propLocal, propEncrypted, dbLocal, dbEncrypted,
                 playable, documentDirectory, fileOnDisk, requestedIneligible>>

\* app/lib/methods/handleMediaDownload.ts:287-300, app/containers/message/hooks/useMediaAutoDownload.tsx:121-137,151-153
DownloadFinishes ==
  /\ downloading # "none"
  /\ downloading' = "none"
  /\ fileOnDisk' = TRUE
  /\ dbLocal' = documentDirectory
  /\ dbEncrypted' = FALSE
  /\ IF downloading = "thisMount"
     THEN /\ overrideDecrypted' = (overrideDecrypted \/ IsEncrypted)
          /\ overrideLink' = TRUE
          /\ status' = "downloaded"
          /\ UNCHANGED listening
     ELSE IF listening
          THEN /\ overrideLink' = TRUE
               /\ status' = "downloaded"
               /\ listening' = FALSE
               /\ UNCHANGED overrideDecrypted
          ELSE UNCHANGED <<status, listening, overrideLink, overrideDecrypted>>
  /\ UNCHANGED <<propLocal, propEncrypted, playable, documentDirectory, requestedIneligible>>

\* app/lib/methods/handleMediaDownload.ts:221-260
MessageRecordRenders ==
  /\ <<propLocal, propEncrypted>> # <<dbLocal, dbEncrypted>>
  /\ propLocal' = dbLocal
  /\ propEncrypted' = dbEncrypted
  /\ UNCHANGED <<status, listening, overrideLink, overrideDecrypted, dbLocal, dbEncrypted,
                 playable, documentDirectory, fileOnDisk, downloading, requestedIneligible>>

\* app/lib/methods/clearCache.ts:44-51
MediaCacheCleared ==
  /\ fileOnDisk' = FALSE
  /\ downloading' = "none"
  /\ dbLocal' = FALSE
  /\ dbEncrypted' \in BOOLEAN
  /\ status' = "to-download"
  /\ listening' = FALSE
  /\ overrideLink' = FALSE
  /\ overrideDecrypted' = FALSE
  /\ propLocal' = FALSE
  /\ propEncrypted' = dbEncrypted'
  /\ UNCHANGED <<playable, documentDirectory, requestedIneligible>>

Next ==
  \/ ThumbnailEffectRuns
  \/ MessageMounts
  \/ TapStartsDownload
  \/ TapCancelsDownload
  \/ DownloadFails
  \/ DownloadFinishes
  \/ MessageRecordRenders
  \/ MediaCacheCleared

\* A frame is extracted only from a video file on disk that is decrypted, in the app's document directory and of a supported type.
extractsOnlyEligibleVideos == ~requestedIneligible
====
