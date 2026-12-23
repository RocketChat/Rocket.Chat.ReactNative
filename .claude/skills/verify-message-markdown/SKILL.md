---
name: verify-message-markdown
description: Property check that message markdown rendering shows exactly the links and images the Rocket.Chat message-parser found — no more, no fewer, never nested, never a user-written internal scheme — no stray emphasis markers, every emoji and color as the old renderer showed it (custom emoji images carry their name as alt text), every channel mention with its typed name and every discussion mention with its display name, the big emoji size only when every emoji shows as one (isBigEmojiOnly), and a non-string msg prop shown as the old renderer showed it, for locally parsed trees, server md (including pre-5.0 emoji without shortCode) and the plain-text fallback. Use when changing app/containers/markdown/serialize.ts, toPlainTextRoot.ts, hooks/useMessageRoot.ts, hooks/useParseOptions.ts, hooks/useMarkdownSegments.ts, the msg handling or EnrichedMarkdownText props in app/containers/markdown/index.tsx, app/lib/hooks/useShortnameToUnicode, app/lib/methods/helpers/discussionMentions.ts, the emoji maps in app/lib/constants/emojis, or bumping @rocket.chat/message-parser or react-native-enriched-markdown.
metadata:
  covers:
    - app/containers/markdown/serialize.ts
    - app/containers/markdown/linkSchemes.ts
    - app/containers/markdown/toPlainTextRoot.ts
    - app/containers/markdown/parseMessage.ts
    - app/containers/markdown/hooks/useParseOptions.ts
    - app/containers/markdown/hooks/useMarkdownSegments.ts
    - app/containers/markdown/hooks/useMessageRoot.ts
    - app/containers/markdown/index.tsx
    - app/containers/message/components/Content/MarkdownContent.tsx
    - app/containers/message/stores/MessageStore.tsx
    - app/lib/hooks/useShortnameToUnicode
    - app/lib/methods/helpers/discussionMentions.ts
    - app/lib/constants/emojis
    - package.json
    - patches/react-native-enriched-markdown+1.2.0.patch
  check: SKIP_KNOWN=1 "$SKILL_DIR/run.sh"
---

# Verify message markdown links and images

## The property

Messages render in two steps. `Markdown` (`index.tsx:40`) turns its `msg` prop into `String(msg || '')`. A message-parser AST then comes from one of three places (`hooks/useMessageRoot.ts`): the server's stored `md` (used unless the message is E2E or translated, `useMarkdownData` in `message/stores/MessageStore.tsx`, passed on by `message/components/Content/MarkdownContent.tsx`), `toPlainTextRoot(msg)` when `msg` is empty, over 10,000 characters (`getParsedRoot` in `parseMessage.ts`) or the parse fails (`subscribeToParsedRoot`, `parseOffThread.ts`), or `@rocket.chat/message-parser` run on `msg`. When `buildRenderSegments` throws, `hooks/useMarkdownSegments.ts` renders `toPlainTextRoot(msg)` instead. Then `buildRenderSegments` in `app/containers/markdown/serialize.ts` writes that AST back out as markdown, and `EnrichedMarkdownText` parses that markdown again natively (an md4c fork) to draw it.

- **Property:**
  1. Every link and image in the native parse is one the message-parser found (a `LINK`, `IMAGE`, resolved mention, channel, timestamp, or custom emoji), and none it found is lost. A custom emoji image's alt text is the emoji name, so VoiceOver reads the name; an `IMAGE` has empty alt text. Source for the alt: commit 405e765271, "name custom emoji for VoiceOver", and its `serialize.test.ts` case `names the emoji in the image alt text so VoiceOver reads it`.
  2. A `LINK` the user wrote to `user://`, `channel://` or `timestamp://` shows only its label.
  3. A mention, channel or timestamp inside a link label is not a link of its own, and no native link contains another link.
  4. The native text, outside code and math, holds the same number of `*`, `_` and `~` as the text the message-parser found.
  5. Every emoji and `COLOR` node shows its text, in order, in the native text: an emoji as the pre-enriched renderer showed it (unicode; custom emoji as an image, which adds no visible text; an ASCII emoticon as typed when `convertAsciiEmoji` is off; otherwise `formatShortnameToUnicode(':shortCode:')`, or `':' + value + ':'` when the node has no `shortCode`), a color as `color:#rrggbb[aa]`.
  6. `isBigEmojiOnly(root, context)` (which `useMarkdownSegments` hands to `buildMarkdownStyle` as the big emoji size) is true exactly when the root is one `BIG_EMOJI` block and every emoji in it shows as an emoji: unicode, a custom emoji, or a name in the app's emoji map (`shortCode`, or `value` when there is no `shortCode`), and an ASCII emoticon only when `convertAsciiEmoji` is on. An unknown shortcode like `:notanemoji:`, or `:)` with `convertAsciiEmoji` off, stays normal size. Source: commit a36345c5ea, "use the big emoji size only when every emoji renders as one".
  7. A non-string `msg` prop (number, boolean, `null`, `undefined`; callers type it as string but pass server JSON, e.g. livechat custom fields through `app/views/RoomInfoView/CustomFields.tsx:11` → `Item.tsx:20`) shows the same visible text the old renderer showed: nothing when `msg` is falsy (`0`, `-0`, `NaN`, `false`, `null`, `undefined`; old `index.tsx:124` `if (msg)`), else `String(msg)` parsed as markdown (old `index.tsx:67`; `git show 6a1df2490d:app/containers/markdown/index.tsx`).
  8. A channel mention shows `#` plus the name as typed, also when the channel's `fname` differs. Only a resolved mention whose name is a generated room name (17 characters of Meteor's `Random.id` alphabet, with at least one digit or uppercase letter) shows its `fname` instead, literally and without spaces at the ends, and keeps the ID when there is no `fname`. Source: commits 12fd33a5ed and 1952768f06, and the `serialize.test.ts` cases `shows a discussion mention with its display name, linked to the discussion` and `shows a channel mention as typed when its display name differs`.
- **Harm if broken:** text a user typed as plain text becomes a tappable link or an image that loads from a remote host; a user-written link fakes a mention or a channel; a tap on a link opens a different target from the one its label shows; VoiceOver reads a custom emoji as "image" instead of its name; a real link or mention stops working; a channel shows a different name from the one typed, or a discussion shows its ID; emphasis the sender wrote shows up as raw `**`, `~~` or `_`; an emoji shows as a bare word or `:undefined:`; a message of unknown shortcodes or unconverted emoticons is drawn at the big emoji size (or a real emoji message at normal size); or a numeric or boolean value, such as a livechat custom field, shows blank.

## How it checks

`harness/check.ts` runs two fast-check properties. The first (`messages`, items 1–6 and 8) generates raw message strings from markdown- and Rocket.Chat-significant fragments (1 in 100 repeated past 10,000 characters, 1 in 10 made only of 1–4 emoji from `EMOJI_FRAGMENTS` so `BIG_EMOJI` roots are common), with random `colors`, `customDomains` and KaTeX options, and a random tree source, and for each one:

1. builds the tree the way the app picks it (`appMessageRoot`, a transcription of `index.tsx:40` `String(msg || '')`, `hooks/useMessageRoot.ts` `md ?? store root`, and in `parseMessage.ts` `getParsedRoot`'s plain-text root for an empty or over-long `msg` and `subscribeToParsedRoot`'s `root ?? toPlainTextRoot(msg)`; the hook uses `useSyncExternalStore` and Redux and the store imports the worklet runtime, so they can't run here): `local-parse` runs the real `@rocket.chat/message-parser` and falls back to the real `toPlainTextRoot` when the message is over 10,000 characters (`MESSAGE_MAX_PARSE_LENGTH`, mirrored) or the parse throws; `server-md` uses the parse as the stored `md`; `server-md-before-5.0` uses it with every `:shortname:` emoji stripped of `shortCode` (`{ type: 'EMOJI', value }`), the shape servers before 5.0 stored (evidence: the old `Emoji` component fell back to `:value:` when `shortCode` was missing, a guard added in "[FIX] Markdown not rendering emojis correctly on server version 5.0.0", commit 30d3b0b9f9; see `git show 6a1df2490d:app/containers/markdown/components/emoji/Emoji.tsx`). Long messages only take `local-parse`: the message-parser takes seconds on 10,000-character inputs;
2. serializes it with the real `buildRenderSegments` from `app/containers/markdown/serialize.ts`, and does steps 2–4 again for `toPlainTextRoot(msg)` (the `useMarkdownSegments` catch path) when that differs from the tree;
3. parses each segment with the library's own C/C++ parser (`node_modules/react-native-enriched-markdown/cpp/parser/MD4CParser.cpp` + `cpp/enrmrkd/`), compiled on the host by `harness/build.sh` into `.scratch/verify-message-markdown/md4c_cli`. `harness/md4c_cli.cpp` sets the same flags the app ends up with: GitHub flavor (`isGFM`), `latexMath`, `admonitions`, and `permissiveAutolinks` (on by default and not exposed as a prop);
4. compares the multiset of `(kind, url)`, plus the alt text for images (`imageAltText`: the `Text` under a native `Image`), from the native AST with the one computed from the message-parser AST (`expectedTargets`: a custom emoji's alt is its name, an `IMAGE`'s is empty), fails on a native `Link` inside a `Link` (`hasNestedLink`), compares the counts of `*`, `_`, `~` in native `Text` nodes outside `Code`, `CodeBlock`, `LatexMath*` and `Image` (`NODES_WITHOUT_VISIBLE_TEXT`; an image's alt text is not drawn) with the counts in the message-parser's visible text (`expectedVisibleText`), finds each emoji, color and channel mention text (`collectOrderedTexts`; `isGeneratedRoomName` restates the discussion rule without calling app code) in that native text in order (`missingInOrder`), and compares the real `isBigEmojiOnly` with `expectedBigEmojiOnly`, derived from the message-parser AST, the app's real emoji maps (`shortnameToUnicodeMap` from `app/lib/constants/emojis/data.ts`, `legacyShortnameToUnicodeMap` from `legacyShortnamesMap.ts`), the custom emoji set and `convertAsciiEmoji`, without calling serializer code.

The context's `formatShortnameToUnicode` is `replaceShortnameWithUnicode`, a transcription of `app/lib/hooks/useShortnameToUnicode/index.tsx:37-43` over the same real maps (the only branch a `:shortCode:` argument reaches; a custom emoji name stays unchanged).

The second property (`non-string msg`, item 7) generates integers, doubles, booleans, `0`, `-0`, `NaN`, `null` and `undefined`, builds the root with `appMessageRoot(msg, undefined, options)`, serializes and natively parses it, and compares the full native visible text with `expectedVisibleText` of what the old renderer parsed (`oldRendererText`: `''` for falsy, else `String(msg)`). It runs `max(1000, RUNS / 20)` inputs.

Tool: property-based testing with fast-check (pinned in `harness/package.json`) on the real code. No verifier runs on this TypeScript, and the question is about every input to real code, not about an order of events, so a model checker does not fit.

## Run it

```bash
.claude/skills/verify-message-markdown/run.sh                # every finding fails the run
SKIP_KNOWN=1 .claude/skills/verify-message-markdown/run.sh   # skip inputs that hit a known finding; use this to judge a change
```

Needs `clang`/`clang++` (Xcode command line tools) and `bun`. Rebuilds the native binary when the library's parser sources change. About 5–8 seconds for the default 20,000 messages, about 60 seconds for 200,000 (each message goes through the native parser twice). `RUNS=<n>` changes the count; `SEED=<n>` replays a run (both properties use it; without it each property prints its own seed).

It prints one `PASS`/`FAIL` line per property (`messages`, `non-string msg`). `PASS` means no counterexample in that many generated inputs. A `messages` `FAIL` prints the message, the message-parser AST, the serialized markdown, both link/image lists, and `matches known findings: <names>` or `none (new)`.

## Known findings

When the check finds a bug that won't be fixed in the same change, add a named predicate over `(msg, tokens)` to `KNOWN_FINDINGS` in `harness/check.ts` and list it here with an example message. `SKIP_KNOWN=1` then skips inputs that match it, so a new break still shows. Delete the entry when its fix lands.

None open. Fixed in the change after c851e386e6:

- `server-md-emoji-without-shortcode`: a server `md` emoji node without `shortCode` (stored before server 5.0), e.g. `:smile:` as `{"type":"EMOJI","value":{"type":"PLAIN_TEXT","value":"smile"}}`, showed `smile` or `:undefined:` at normal size. `resolveEmoji` in `serialize.ts` now treats a node as an ASCII emoticon only when it has a `shortCode` that differs from its value, and falls back to `:value:` as the shortname, as the old `Emoji` component did (commit 30d3b0b9f9).
- `non-string-msg-renders-nothing`: a truthy non-string `msg` such as `42` (a numeric livechat custom field) rendered nothing. `index.tsx:40` now passes `String(msg || '')`, as the old renderer did.

The check can still fail: with the custom emoji alt dropped (`![]`) or written as `:name:`, `messages` fails within 5 inputs at `SEED=42` on `:party_cat:` with `links/images differ`; with the old `resolveEmoji` guard put back, `messages` fails within a few hundred inputs on `:smile:` from `server-md-before-5.0` (rendered `smile`, `isBigEmojiOnly` false); with the transcription put back to `msg ?? ''`, `non-string msg` fails within a few inputs.

With `getChannelMentionLabel` changed to always return the name, always return `fname || name`, or accept a 17-letter lowercase name, `messages` fails within 200 inputs at `SEED=42`.

The md4c rules the serializer has to respect, learned from the findings fixed so far (all in `serialize.ts`):

- A line starting with a tab or 4+ spaces is an indented code block: `withoutLeadingIndent` strips it from paragraphs and list items.
- A blank line inside inline content ends the paragraph: `escapePlainText` collapses newlines to a space.
- Link destinations decode entities, and a backtick there can start a code span: `escapeUrl` backslash-escapes `\`, `<`, `>`, `&` and the backtick.
- `**`, `_` and `~~` open only after whitespace, punctuation or line start and close only before them (Unicode `Zs`, `P` and `S` categories), never next to whitespace on the inside, and two runs of the same character merge: `wrapEmphasis` moves edge whitespace outside the delimiters and drops emphasis around whitespace only, and `padEmphasisSpan` adds a hair space (U+200A) where a neighbour would break the run.
- Links can't nest: inside a link label, mentions and channels render as bold text (plain when already bold) and timestamps as their label; a `LINK` to an internal scheme (`isInternalLink` in `linkSchemes.ts`) is flattened into its label before padding.
- A code span closes only on a backtick run of the same length, so two code spans written back to back merge into one run: `padCodeSpan` adds a hair space (U+200A) before a code span that follows a backtick.
- `$`/`$$` only opens after whitespace or punctuation and only closes before them, `$` runs must match in length, and code spans and `<…>` autolinks inside a formula win over the math: `serializeMath` puts formulas on one line, drops `%` comments and empty formulas, falls back to inline code for content with `$`, `` ` ``, a trailing `\` or an `<…>` autolink, and `padMathSpan` adds a hair space (U+200A) next to a letter or `$`.

## Real bug or modeling error?

A failure is a modeling error only when the harness disagrees with the app, not with your expectation. Check in this order:

1. **Flags.** The props on `EnrichedMarkdownText` in `app/containers/markdown/index.tsx` (`flavor`, `md4cFlags`) and the defaults in `node_modules/react-native-enriched-markdown/src/native/EnrichedMarkdownText.tsx` must match `harness/md4c_cli.cpp`.
2. **Expected lists.** `expectedTargets` and `expectedVisibleText` in `harness/check.ts` mirror product rules on purpose: a leading `LINK` whose label is only whitespace is dropped and the rest of the paragraph kept (`resolveParagraphNodes`), an `IMAGE` source is percent-encoded like `encodeURI` but keeping valid `%XX` escapes and replacing lone surrogates (`percentEncodedImageSource`, from `percentEncodeUrl` in commit 9bb39b5e2d, "like the old Image component did"), unresolved mentions and channels render as plain text, `@all`/`@here` link to `user://all|here`, the current user gets `?me=1`, internal-scheme `LINK`s and mentions inside link labels are not links, custom emoji show no visible text and carry their name (`party_cat`, unescaped) as image alt text while an `IMAGE` carries none, and an ASCII emoticon such as `:*` shows as typed when the user's `convertAsciiEmoji` preference is off. If serialize.ts changes one of these rules on purpose, change it here too.
3. **Transcriptions.** `appMessageRoot` and `replaceShortnameWithUnicode` copy app logic that can't be imported (hooks); each cites its source lines. If those lines changed, update the copy before judging a failure.
4. **Context.** `buildContext` resolves two of every three mentioned users/channels with a display name (`fname`) that differs from the name; only a generated room name shows it. The discussion `oBQqALQgLGiATgdHp` has an `fname` full of markdown and `xK7mPqR2tYwZa9BcD` has none. It also treats `party`, `cust` and `party_cat` (a name the serializer must escape) as custom emoji. `convertAsciiEmoji` is random per message. A failure that depends on the context stub, not on the message, is a harness problem.

Anything else is a real bug. Report the message string and the two lists; don't weaken the property or remove fragments from `FRAGMENTS` to make it pass.

## Coverage and sync

Last confirmed to describe the code at commit `a1483f7454`. A mention of a discussion shows the discussion's `fname`, which users type, so the harness gives one mentioned discussion a name full of markdown with a space at each end: it must show literally and add no link or image. The fragments also hold a discussion without `fname`, the 17-letter lowercase channel `#marketingsupports`, and a channel whose name starts with a discussion ID.

A deterministic dense Message exercises both Mention indexes. The native targets must preserve the first username, display name, team, or Channel match and leave a Channel with a missing ID unresolved.

- `app/containers/markdown/serialize.ts`: `buildRenderSegments` and everything it calls, including `percentEncodeUrl`, the `COLOR` case and the custom emoji alt in `serializeEmoji`.
- `app/containers/markdown/toPlainTextRoot.ts`: imported and fed through the serializer.
- `app/containers/markdown/hooks/useMessageRoot.ts`, `parseMessage.ts` (`MESSAGE_MAX_PARSE_LENGTH`, `getParsedRoot`, `subscribeToParsedRoot`): the choice between server `md`, the empty and 10,000-character plain-text roots, the failed-parse fallback and the local parse, transcribed in `appMessageRoot`.
- `app/containers/markdown/serialize.ts` `isBigEmojiOnly` (and `resolveEmoji`, which it shares with the serializer).
- `app/lib/hooks/useShortnameToUnicode/index.tsx:37-43` (`replaceShortnameWithUnicode`, transcribed) and the real emoji maps in `app/lib/constants/emojis/data.ts` and `legacyShortnamesMap.ts`.
- `app/containers/message/stores/MessageStore.tsx` `useMarkdownData` and `app/containers/message/components/Content/MarkdownContent.tsx`: server `md` reaches the serializer (E2E/translated messages take the local-parse path, which is generated too).
- `app/lib/methods/helpers/discussionMentions.ts` `getChannelMentionLabel`, imported through the serializer.
- `app/containers/markdown/linkSchemes.ts`: `isInternalLink` and the link builders the serializer uses.
- `app/containers/markdown/hooks/useParseOptions.ts`: the harness parses with the same options (`colors`, `emoticons: true`, `customDomains`, optional `katex`).
- `app/containers/markdown/hooks/useMarkdownSegments.ts`: the serializer context it builds (`convertAsciiEmoji` and the mention preferences) and its `toPlainTextRoot(msg)` catch path.
- `app/containers/markdown/index.tsx`: the `flavor` and `md4cFlags` props on `EnrichedMarkdownText`, and `String(msg || '')` (line 40).
- `@rocket.chat/message-parser` 0.33.0 and `react-native-enriched-markdown` 1.2.0 (`cpp/parser/MD4CParser.cpp`, `cpp/enrmrkd/`), versions from `package.json`.
- Generator reach per 20,000 messages (from a node-type count over generated inputs): about 1,900 nested list items, 200 code blocks, 250 multi-line quotes, 9,000 links, 3,900 user mentions; at c851e386e6 (seed 42) 217 messages over 10,000 characters, 44 parses that throw, 301 messages with a `COLOR` node, 3,665 images of which 2,896 have a source that percent-encoding changes, 89 messages with an emoji node without `shortCode`, and about a third of messages from each tree source. Big emoji (seed 42, 20,000 samples): 1,592 `BIG_EMOJI` roots (515 local, 566 server `md`, 511 pre-5.0), 825 expected big and 767 expected normal, 247 with an unknown `:shortname:`, 366 with a custom emoji, 967 with an ASCII emoticon (484 with `convertAsciiEmoji` on), 297 with an emoji without `shortCode`. Non-string `msg` (1,000 samples): 579 truthy (465 numbers, 114 `true`), 421 falsy. Image alt at 31c53ded60 (seed 42, both properties, plain-text fallback included): 1,129 custom emoji images with alt text, 395 of them `party_cat`, 1 inside a link; 3,065 images with empty alt.

To see whether the check needs another look:

```bash
git diff a1483f7454 -- app/containers/markdown/serialize.ts app/containers/markdown/linkSchemes.ts app/containers/markdown/toPlainTextRoot.ts app/containers/markdown/parseMessage.ts app/containers/markdown/hooks/useParseOptions.ts app/containers/markdown/hooks/useMarkdownSegments.ts app/containers/markdown/hooks/useMessageRoot.ts app/containers/markdown/index.tsx app/containers/message/components/Content/MarkdownContent.tsx app/containers/message/stores/MessageStore.tsx app/lib/hooks/useShortnameToUnicode app/lib/methods/helpers/discussionMentions.ts app/lib/constants/emojis package.json patches/react-native-enriched-markdown+1.2.0.patch
```

Move the sync commit forward only after reading that diff, updating `expectedTargets` / `expectedVisibleText` / `parseOptions` / `md4c_cli.cpp` / `KNOWN_FINDINGS` to match, and seeing `SKIP_KNOWN=1 RUNS=200000 run.sh` pass at the new commit.

## Not covered

- Visible text beyond `*`, `_`, `~`, emoji and colors: other escapes that show up literally, emphasis that silently disappears, or text that disappears are not compared.
- Older server `md` shapes other than emoji without `shortCode`: the repo has only message-parser 0.33.0 in `node_modules` and no parser changelog, so no other old shape is cited and none is generated. The pre-5.0 variant keeps ASCII emoticon nodes as 0.33.0 makes them, and its `md` always matches `msg`.
- Server `md` for messages over 10,000 characters (the message-parser is too slow on them to generate); those go through the local plain-text path only.
- What `buildMarkdownStyle` does with the big emoji flag (font size, image size); only the flag is checked.
- Non-string `msg` that is an array or object (an array has a `length`, so it reaches the parser), and non-string `msg` together with `md`.
- The ASCII branch of the real `formatShortnameToUnicode` (`regAscii`): the serializer only passes `:shortCode:`, and the transcription covers that branch only.
- The parse cache, subscriptions and the worklet runtime in `parseMessage.ts` / `parseOffThread.ts` (see the `verify-parse-store` skill), and whether `md` really is withheld for E2E and translated messages.
- Native side after parsing: the iOS/Android span builders, `onLinkPress` handling in `hooks/useMarkdownLinkPress.ts`, and the image downloader patch.
- `TextLinkRecognizer` (host-regex link detection); the app passes no regexes today.
- Inputs outside the `FRAGMENTS` alphabet and longer than 24 fragments. A pass is "no counterexample found", not a proof.
- `MarkdownPreview` (`components/Preview.tsx`), which doesn't go through this serializer, and its `replaceDiscussionMentions`.
- Which channels reach the serializer: `useDiscussionChannels` in `MarkdownContent.tsx` and the `getMentionedDiscussionNames` regex that decides which discussions it looks up. That regex has its own unit tests.
- Custom emoji names other than `party`, `cust` and `party_cat`: names with `+`, `-` or digits are not generated, so their alt escaping is not exercised. What VoiceOver or TalkBack actually reads from the alt is native and not checked here.
- The `IMAGE` label the message-parser keeps (`![label](src)`): the serializer writes no alt for it, and the check expects none.
