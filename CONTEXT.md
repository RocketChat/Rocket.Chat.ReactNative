# Ubiquitous Language

Terms whose meaning here is not obvious from their name, and traps the code does not spell out. Each entry: **Term**: definition. _Avoid:_ words not to use for it.

## Rooms

- **Room**: server-side conversation container (name, type, settings). Types: **Channel** `'c'` (public), **Group** `'p'` (private), **Direct Message** `'d'`, **Omnichannel Room** `'l'`. _Avoid:_ Chat, conversation
- **Subscription**: a user's relationship to a Room, holding per-user state (unread count, favorite, open); never a **DDP Subscription**. _Avoid:_ Membership, room entry
- **Room Membership**: exactly one of **Subscribed Room** (Subscription exists, status not `invited`), **Invited** (status `invited`, not yet accepted), or **Preview Mode** (no Subscription; Room data comes from navigation params or a REST lookup, until the user joins). _Avoid:_ Joined flag
- **Thread**: branched conversation spawned from one Message, identified by `tmid`. **Thread Message**: a Message with `tmid`. **Thread Parent**: the Message it points at. _Avoid:_ Reply chain, thread reply, thread root
- **Discussion**: a full Room spawned from a parent Room, identified by `prid`. _Avoid:_ Sub-room
- **Team**: groups Channels and users; has one main Room. _Avoid:_ Workspace (a different thing)
- **Broadcast Room**: only authorized users send; others can only **Reply Broadcast** (reply to an existing Message)

## Messages

- **System Message**: any Message with a `t` type field. Room events and typed events render in separate branches:
  - **Info Message**: room event (joined, archived, role changed, muted), compact and non-interactive
  - **Discussion-Created Message** (`'discussion-created'`), **Call Message** (`'jitsi_call_started'` or `'videoconf'`), **Encrypted Message** (`'e2e'`, pending decryption: `e2e !== 'done'`)
- **Status** (`status`), exactly one at a time: **Sent** (`0`; not proof of delivery), **Temp** (`1`, local, unconfirmed), **Error** (`2`)
- **Pinned** (important for the whole Room) and **Starred** (visible only to that user) are independent of Status and of each other
- **Ignored User**: a User the current user hid in one Room (`room.ignored`). **Ignored Message**: theirs; placeholder, revealed per Message on tap. _Avoid:_ Muted
- **Message Preview**: Message rendered with `isPreview`, as in the Forward Message screen. Search results and pinned Messages are not previews: they can be tapped or long-pressed
- **Grouped Message**: continues a same-author run within `Message_GroupingPeriod`, so it has no **Message Header**. The Header is derived from the adjacent older Message (author, time, status, thread)
- **Message Action**: exactly **Quote** (one or more Messages), **Edit** (one Message the user may edit: their own, or anyone's with the edit permission), or **React** (one Message). Replying is not one. **Message Action State** is the active one and its targets, owned by the per-Room MessageActionStore
- **Positional State**: RoomView (`useJumpToMessage`) decides, resolves the anchor and requests; the List component scrolls and renders the highlight

## Message Loading

- **Message Window**: the range of Messages the Room view observes and renders, not what is synced. Either a **Live Window** (ends at the **Live Tail**, the newest end; the default; follows new Messages) or an **Anchored Window** (around a Jump to Message target; does not follow)
- **Chunk**: contiguous run of Messages synced locally. **Gap**: Messages on the server but not local, between Chunks
- **Loader Row**: placeholder Message record marking a Gap; when it becomes visible it triggers a server fetch. **Older Loader**: types `MORE`, `PREVIOUS_CHUNK`. **Newer Loader**: `NEXT_CHUNK`. _Avoid:_ Load more
- **Room History**: older Messages fetched on demand (`roomHistoryRequest`). _Avoid:_ Message history
- **Jump to Message**: re-position the Room view onto a target. A target from the server outside the Message Window, and not in a Thread, needs a surrounding Chunk (`loadSurroundingMessages`). Each side gets a Loader only when the server has more Messages there and the Chunk's edge Message is not already local

## Timestamp Trust Boundary

- **Server Timestamp**: `_updatedAt` from a server response
- **Device Timestamp**: `_updatedAt` on a WatermelonDB row written by the device clock (offline/Temp/Error sends, push-inserted rows, `normalizeMessage`'s `_updatedAt || new Date()` fallback). Never a cursor
- **Last Open**: Subscription fetch cursor (`lastOpen` column), the newest Server Timestamp received for the Room. Take it from the raw payload before `normalizeMessage` / `buildMessage`; never from a database row or `Date.now()`. Not when the user last opened the Room, and not a read receipt
- **Last Seen**: read receipt (`ls`); anchors the **Unread Separator**

A Last Open too low costs a re-fetch; too high and the server never delivers the change. Prefer the lower cursor. Using one column as both Last Open and Last Seen produced permanently invisible Messages.

## Emojis

Reactions and the frequently used table store emoji by name, never glyph. An unresolvable name renders as literal `:shortname:`, so names are only ever added to the resolvable set. Dataset generation: [emojis](docs/emojis.md).

- **Shortname**: colon-wrapped `:name:` in Message text and a Reaction's `emoji`; the only form `useShortnameToUnicode` resolves
- **Listed Name**: the one Shortname per listed emoji the picker shows (`emojisByCategory`) and search returns
- **Alias**: another Shortname for the same emoji; searchable, answered with the Listed Name (`water_wave` finds `ocean`)
- **Legacy Shortname**: hand-maintained, absent from the dataset, resolved by fallback for older clients
- **Pinned Shortname**: held at a previous release's glyph at generation time (`scripts/pinned-shortnames.json`) when upstream reassigns it
- **Shortname forms**: in-app APIs pass the bare name (`IEmoji`, `emojisByCategory` and `aliasesByEmojiName` keys, `DEFAULT_EMOJIS`, `searchEmojiNames`, the frequently used table's `content`, the name `setReaction` sends). Message text, a Reaction's `emoji`, and `shortnameToUnicodeMap` keys are colon-wrapped. `formatShortnameToUnicode` matches only colon-wrapped: wrap bare names before resolving, strip stored ones before name lookup

## Omnichannel

- **Visitor**: external customer, identified by token. **Agent**: User handling Omnichannel (`statusLivechat`), grouped for routing by **Department**. **Served By**: the assigned Agent
- **Inquiry**: queued request for an Omnichannel Room; the Room already exists, and taking the Inquiry assigns the Agent. **Return to Queue** makes it available again
- **Transfer**: move to another Agent or Department (the code also says `forwardRoom`)

## Encryption

- **E2E Encryption**: AES-SHA2, versions `rc.v1.aes-sha2`, `rc.v2.aes-sha2`. **E2E Key**: a user's public/private key pair
- **OTR**: ephemeral two-user mode, separate from E2E Encryption

## Calls

- **Video Conference** (`videoConf`, Redux) and **VOIP** (`voip`, Zustand, media signaling) are separate features
- **Native Accept**: incoming VOIP answered by CallKit (iOS) / Telecom (Android) before JS; native sends the REST accept, JS reconciles on launch via initial events
- **Per-call DDP**: short-lived native DDP client per incoming VOIP call, separate from the app DDP session
- **Media Signal**: typed event of `@rocket.chat/media-signaling` over DDP `stream-notify-user`, replayable via REST `media-calls.stateSignals`
- **Pending Hangup**: in-memory call id recorded whenever End is tapped, whatever the WebSocket state, in case the hangup never arrives. It replays after the next disconnect, reconnect and login

## Workspace & Connection

- **Workspace**: a Rocket.Chat deployment. **Server** is its legacy name, still in code (`server`, `serversHistory`, `selectServer`). Use Workspace in prose, new names, and copy; renaming is a migration. "Server" as the remote side (_server response_) stays valid
- **Workspace History**: previously connected Workspaces
- **Socket Health**: whether the Workspace's WebSocket is alive; round trip when in doubt, reopen when dead
- **DDP Subscription**: server-push feed opened by name and params; the SDK derives its id from them, so identical requests share one

## Navigation

- **Outside Stack**: unauthenticated screens. **Inside Stack**: authenticated screens, containing the **Chats Stack** (room list, room view, room actions)
- **Master-Detail**: tablet two-pane layout

## Flagged ambiguities

- **Unread fields** on a Subscription: Unread (count), User Mentions (`@mentioned` me), Group Mentions (`@all`/`@here`), Tunread (Thread IDs with unread replies), Alert (unread mentions or activity)
- **Room types `'e2e'` and `'thread'`** in the `SubscriptionType` enum are FIXME-marked flags, not room types
- **`isThreadReply`** is a rendering position: the first Thread Message of a run shown in the parent Room, with the "in reply to" header. False when there is no older Message above it, or when that Message is its Thread Parent
- **Preview**: Message Preview (`isPreview`) vs `PreviewContent` (compact Thread Message body in the parent Room)
- **Muted**: a moderator mute removes send permission (`user-muted`/`mute_unmute` System Messages); an Ignored User is a personal filter
