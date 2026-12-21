import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import fc from 'fast-check';
import { parse, type Options, type Root, type Inlines, type Paragraph, type Blocks } from '@rocket.chat/message-parser';

import { buildRenderSegments, isBigEmojiOnly, type ISerializeContext } from '../../../../app/containers/markdown/serialize';
import { toPlainTextRoot } from '../../../../app/containers/markdown/toPlainTextRoot';
import { shortnameToUnicodeMap } from '../../../../app/lib/constants/emojis/data';
import { legacyShortnameToUnicodeMap } from '../../../../app/lib/constants/emojis/legacyShortnamesMap';

const REPO_ROOT = resolve(import.meta.dir, '../../../..');
const PARSER_BINARY = resolve(REPO_ROOT, '.scratch/verify-message-markdown/md4c_cli');
const BASE_URL = 'https://chat.example.com';
const MY_USERNAME = 'alice';
const RUNS = Number(process.env.RUNS ?? 20000);
const SEED = process.env.SEED ? Number(process.env.SEED) : undefined;
const SKIP_KNOWN = process.env.SKIP_KNOWN === '1';
const MESSAGE_MAX_PARSE_LENGTH = 10000;

const CUSTOM_EMOJI = new Set(['party', 'cust', 'party_cat']);

type TEmojiNode = Extract<Inlines, { type: 'EMOJI' }>;

const KNOWN_FINDINGS: Record<string, (msg: unknown, tokens: Root) => boolean> = {};

const knownFindingsHit = (msg: unknown, tokens: Root): string[] =>
	Object.entries(KNOWN_FINDINGS)
		.filter(([, hits]) => hits(msg, tokens))
		.map(([name]) => name);

interface IRenderedNode {
	type: string;
	content?: string;
	attributes?: Record<string, string>;
	children?: IRenderedNode[];
}

const nativeParser = spawn(PARSER_BINARY, [], { stdio: ['pipe', 'pipe', 'inherit'] });
const nativeLines = createInterface({ input: nativeParser.stdout })[Symbol.asyncIterator]();

const parseNative = async (markdown: string): Promise<IRenderedNode> => {
	const bytes = Buffer.from(markdown, 'utf8');
	nativeParser.stdin.write(`${bytes.length}\n`);
	nativeParser.stdin.write(bytes);
	const { value } = await nativeLines.next();
	return JSON.parse(value);
};

type TExpectedTarget = { kind: 'link' | 'image'; url: string; alt?: string };

const timestampToUnixSeconds = (timestamp: string): number => {
	if (/^-?\d{10}$/.test(timestamp)) return Number(timestamp);
	if (/^-?\d{13}$/.test(timestamp)) return Math.floor(Number(timestamp) / 1000);
	return Math.floor(new Date(timestamp).valueOf() / 1000);
};

const collectMentionNames = (tokens: unknown, type: 'MENTION_USER' | 'MENTION_CHANNEL', names = new Set<string>()) => {
	if (Array.isArray(tokens)) tokens.forEach(token => collectMentionNames(token, type, names));
	else if (tokens && typeof tokens === 'object') {
		const node = tokens as { type?: string; value?: unknown };
		if (node.type === type) names.add((node.value as { value: string }).value);
		Object.values(node).forEach(child => collectMentionNames(child, type, names));
	}
	return names;
};

// app/lib/hooks/useShortnameToUnicode/index.tsx:37-43 (replaceShortnameWithUnicode), the only branch a ':shortCode:' argument reaches
const replaceShortnameWithUnicode = (shortname: string): string =>
	CUSTOM_EMOJI.has(shortname.replace(/:/g, ''))
		? shortname
		: shortnameToUnicodeMap[shortname] || legacyShortnameToUnicodeMap[shortname] || shortname;

const isKnownEmojiName = (name: string): boolean =>
	`:${name}:` in shortnameToUnicodeMap || `:${name}:` in legacyShortnameToUnicodeMap;

const showsAsEmoji = (node: TEmojiNode, convertAsciiEmoji: boolean): boolean => {
	if ('unicode' in node) return true;
	if (CUSTOM_EMOJI.has(node.value.value.replace(/:/g, ''))) return true;
	if (!node.shortCode) return isKnownEmojiName(node.value.value);
	const isAsciiEmoticon = node.value.value !== node.shortCode;
	if (isAsciiEmoticon && !convertAsciiEmoji) return false;
	return isKnownEmojiName(node.shortCode);
};

const expectedBigEmojiOnly = (tokens: Root, convertAsciiEmoji: boolean): boolean =>
	tokens.length === 1 &&
	tokens[0].type === 'BIG_EMOJI' &&
	tokens[0].value.every(node => showsAsEmoji(node as TEmojiNode, convertAsciiEmoji));

const buildContext = (tokens: Root, convertAsciiEmoji: boolean, isRTLLayout = false): ISerializeContext => {
	const userNames = [...collectMentionNames(tokens, 'MENTION_USER')].filter(name => name !== 'all' && name !== 'here');
	const channelNames = [...collectMentionNames(tokens, 'MENTION_CHANNEL')];
	return {
		mentions: userNames.filter((_, index) => index % 3 !== 2).map(name => ({ _id: `rid-${name}`, username: name, type: 'user' })),
		channels: channelNames.filter((_, index) => index % 3 !== 2).map(name => ({ _id: `cid-${name}`, name })),
		useRealName: false,
		username: MY_USERNAME,
		mentionsWithAtSymbol: true,
		roomsWithHashTagSymbol: true,
		getCustomEmoji: (name: string) => (CUSTOM_EMOJI.has(name) ? ({ name, extension: 'png' } as any) : null),
		baseUrl: BASE_URL,
		convertAsciiEmoji,
		formatShortnameToUnicode: replaceShortnameWithUnicode,
		isRTLLayout
	};
};

const INTERNAL_SCHEME = /^(user|channel|timestamp):\/\//i;

const linkLabel = (node: Extract<Inlines, { type: 'LINK' }>): Inlines[] =>
	(Array.isArray(node.value.label) ? node.value.label : [node.value.label]) as Inlines[];

const isRenderedLink = (node: Extract<Inlines, { type: 'LINK' }>): boolean =>
	!!node.value.src.value && !INTERNAL_SCHEME.test(node.value.src.value);

const VALID_PERCENT_ESCAPE = /(%[0-9A-Fa-f]{2})/;

const percentEncodedImageSource = (src: string): string =>
	src
		.split(VALID_PERCENT_ESCAPE)
		.map((part, index) => (index % 2 === 1 ? part : encodeURI(part.toWellFormed())))
		.join('');

const expectedInline = (node: Inlines, context: ISerializeContext, out: TExpectedTarget[], insideLink = false): void => {
	switch (node.type) {
		case 'BOLD':
		case 'ITALIC':
		case 'STRIKE':
		case 'SPOILER':
			node.value.forEach(child => expectedInline(child as Inlines, context, out, insideLink));
			return;
		case 'LINK': {
			const rendered = isRenderedLink(node);
			if (rendered) out.push({ kind: 'link', url: node.value.src.value });
			linkLabel(node).forEach(child => expectedInline(child, context, out, insideLink || rendered));
			return;
		}
		case 'MENTION_USER': {
			if (insideLink) return;
			const name = node.value.value;
			if (name === 'all' || name === 'here') {
				out.push({ kind: 'link', url: `user://${name}` });
				return;
			}
			const found = context.mentions?.find(mention => mention.username === name || mention.name === name);
			if (found) {
				const query = found.type === 'team' ? '?team=1' : name === context.username ? '?me=1' : '';
				out.push({ kind: 'link', url: `user://${found._id}${query}` });
			}
			return;
		}
		case 'MENTION_CHANNEL': {
			if (insideLink) return;
			const found = context.channels?.find(channel => channel.name === node.value.value);
			if (found?._id) out.push({ kind: 'link', url: `channel://${found._id}` });
			return;
		}
		case 'EMOJI': {
			if ('unicode' in node) return;
			const name = node.value.value.replace(/:/g, '');
			if (CUSTOM_EMOJI.has(name))
				out.push({ kind: 'image', url: `${BASE_URL}/emoji-custom/${encodeURIComponent(name)}.png`, alt: name });
			return;
		}
		case 'TIMESTAMP':
			if (insideLink) return;
			out.push({ kind: 'link', url: `timestamp://${timestampToUnixSeconds(node.value.timestamp)}` });
			return;
		case 'IMAGE':
			out.push({ kind: 'image', url: percentEncodedImageSource(node.value.src.value), alt: '' });
			return;
		default:
	}
};

const isBlankLink = (node: Inlines | undefined): boolean =>
	node?.type === 'LINK' && linkLabel(node).every(labelNode => labelNode.type === 'PLAIN_TEXT' && labelNode.value.trim() === '');

const visibleParagraphNodes = (value: Paragraph['value']): Paragraph['value'] => {
	if (!isBlankLink(value[0] as Inlines)) return value;
	const [, next, ...rest] = value;
	if (next?.type === 'PLAIN_TEXT') return [{ ...next, value: next.value.trimStart() }, ...rest];
	return value.slice(1);
};

const expectedParagraph = (value: Paragraph['value'], context: ISerializeContext, out: TExpectedTarget[]) => {
	visibleParagraphNodes(value).forEach(node => expectedInline(node as Inlines, context, out));
};

const expectedList = (list: any, context: ISerializeContext, out: TExpectedTarget[]): void =>
	list.value.forEach((item: any) => {
		item.value.forEach((node: Inlines) => expectedInline(node, context, out));
		(item.nested ?? []).forEach((child: any) => expectedList(child, context, out));
	});

const expectedTargets = (tokens: Root, context: ISerializeContext): TExpectedTarget[] => {
	const out: TExpectedTarget[] = [];
	if (tokens.length === 1 && tokens[0].type === 'BIG_EMOJI') {
		tokens[0].value.forEach(emoji => expectedInline(emoji as Inlines, context, out));
		return out;
	}
	for (const block of tokens as Array<Paragraph | Blocks>) {
		switch (block.type) {
			case 'PARAGRAPH':
				expectedParagraph(block.value, context, out);
				break;
			case 'HEADING':
				block.value.forEach(node => expectedInline(node as Inlines, context, out));
				break;
			case 'QUOTE':
			case 'SPOILER_BLOCK':
				block.value.forEach(paragraph => expectedParagraph((paragraph as Paragraph).value, context, out));
				break;
			case 'UNORDERED_LIST':
			case 'ORDERED_LIST':
			case 'TASKS':
				expectedList(block, context, out);
				break;
			case 'TABLE':
				[block.value.header, ...block.value.rows.map(row => row.value)].forEach(cells =>
					cells.forEach(cell => cell.value.forEach(node => expectedInline(node as Inlines, context, out)))
				);
				break;
			default:
		}
	}
	return out;
};

const imageAltText = (node: IRenderedNode): string =>
	(node.type === 'Text' ? (node.content ?? '') : '') + (node.children ?? []).map(imageAltText).join('');

const renderedTargets = (node: IRenderedNode, out: TExpectedTarget[] = []): TExpectedTarget[] => {
	if (node.type === 'Link') out.push({ kind: 'link', url: node.attributes?.url ?? '' });
	if (node.type === 'Image') out.push({ kind: 'image', url: node.attributes?.url ?? '', alt: imageAltText(node) });
	node.children?.forEach(child => renderedTargets(child, out));
	return out;
};

const hasNestedLink = (node: IRenderedNode, insideLink = false): boolean =>
	(insideLink && node.type === 'Link') ||
	(node.children ?? []).some(child => hasNestedLink(child, insideLink || node.type === 'Link'));

const EMPHASIS_MARKERS = /[*_~]/g;

const markerCount = (text: string): string => {
	const counts: Record<string, number> = {};
	for (const marker of text.match(EMPHASIS_MARKERS) ?? []) counts[marker] = (counts[marker] ?? 0) + 1;
	return JSON.stringify(Object.entries(counts).sort());
};

const emojiText = (node: TEmojiNode, context: ISerializeContext): string => {
	if ('unicode' in node) return node.unicode;
	if (context.getCustomEmoji(node.value.value.replace(/:/g, ''))) return '';
	if (!node.shortCode) return context.formatShortnameToUnicode(`:${node.value.value}:`);
	if (!context.convertAsciiEmoji && node.value.value !== node.shortCode) return node.value.value;
	return context.formatShortnameToUnicode(`:${node.shortCode}:`);
};

const collectEmojiAndColorTexts = (tokens: unknown, context: ISerializeContext, out: string[] = []): string[] => {
	if (Array.isArray(tokens)) tokens.forEach(token => collectEmojiAndColorTexts(token, context, out));
	else if (tokens && typeof tokens === 'object') {
		const node = tokens as Record<string, unknown>;
		if (node.type === 'EMOJI' || node.type === 'COLOR') {
			const text = expectedTextInline(node as Inlines, context);
			if (text) out.push(text);
			return out;
		}
		Object.values(node).forEach(child => collectEmojiAndColorTexts(child, context, out));
	}
	return out;
};

const missingInOrder = (expected: string[], text: string): string | undefined => {
	let from = 0;
	for (const part of expected) {
		const at = text.indexOf(part, from);
		if (at < 0) return part;
		from = at + part.length;
	}
	return undefined;
};

const toHexByte = (channel: number): string => channel.toString(16).padStart(2, '0');

const expectedTextInline = (node: Inlines, context: ISerializeContext): string => {
	switch (node.type) {
		case 'PLAIN_TEXT':
			return node.value;
		case 'BOLD':
		case 'ITALIC':
		case 'STRIKE':
		case 'SPOILER':
			return node.value.map(child => expectedTextInline(child as Inlines, context)).join('');
		case 'LINK':
			return linkLabel(node)
				.map(child => expectedTextInline(child, context))
				.join('');
		case 'MENTION_USER': {
			const found = context.mentions?.find(mention => mention.username === node.value.value);
			return `@${found?.username ?? node.value.value}`;
		}
		case 'MENTION_CHANNEL':
			return `#${node.value.value}`;
		case 'EMOJI':
			return emojiText(node, context);
		case 'COLOR': {
			const { r, g, b, a } = node.value;
			return `color:#${(a === 255 ? [r, g, b] : [r, g, b, a]).map(toHexByte).join('')}`;
		}
		default:
			return '';
	}
};

const expectedTextParagraph = (value: Paragraph['value'], context: ISerializeContext): string =>
	visibleParagraphNodes(value)
		.map(node => expectedTextInline(node as Inlines, context))
		.join('');

const expectedTextList = (list: any, context: ISerializeContext): string =>
	list.value
		.map(
			(item: any) =>
				item.value.map((node: Inlines) => expectedTextInline(node, context)).join('') +
				(item.nested ?? []).map((child: any) => expectedTextList(child, context)).join('')
		)
		.join('');

const expectedVisibleText = (tokens: Root, context: ISerializeContext): string => {
	if (tokens.length === 1 && tokens[0].type === 'BIG_EMOJI') {
		return tokens[0].value.map(emoji => emojiText(emoji as Extract<Inlines, { type: 'EMOJI' }>, context)).join('');
	}
	return (tokens as Array<Paragraph | Blocks>)
		.map(block => {
			switch (block.type) {
				case 'PARAGRAPH':
					return expectedTextParagraph(block.value, context);
				case 'HEADING':
					return block.value.map(node => expectedTextInline(node as Inlines, context)).join('');
				case 'QUOTE':
				case 'SPOILER_BLOCK':
					return block.value.map(paragraph => expectedTextParagraph((paragraph as Paragraph).value, context)).join('');
				case 'UNORDERED_LIST':
				case 'ORDERED_LIST':
				case 'TASKS':
					return expectedTextList(block, context);
				case 'TABLE':
					return [block.value.header, ...block.value.rows.map(row => row.value)]
						.flatMap(cells => cells.map(cell => cell.value.map(node => expectedTextInline(node as Inlines, context)).join('')))
						.join('');
				default:
					return '';
			}
		})
		.join('');
};

const NODES_WITHOUT_VISIBLE_TEXT = new Set(['Code', 'CodeBlock', 'LatexMathInline', 'LatexMathDisplay', 'Image']);

const renderedVisibleText = (node: IRenderedNode): string =>
	NODES_WITHOUT_VISIBLE_TEXT.has(node.type)
		? ''
		: (node.type === 'Text' ? (node.content ?? '') : '') + (node.children ?? []).map(renderedVisibleText).join('');

const FRAGMENTS = [
	' ',
	' ',
	' ',
	'\n',
	'\n\n',
	'\t',
	'    ',
	'a',
	'word',
	'x1',
	'.',
	',',
	':',
	';',
	'/',
	'?',
	'=',
	'&',
	'%',
	'"',
	"'",
	'*',
	'**',
	'_',
	'__',
	'~',
	'~~',
	'||',
	'`',
	'```',
	'\\',
	'[',
	']',
	'(',
	')',
	'!',
	'<',
	'>',
	'#',
	'## ',
	'> ',
	'- ',
	'1. ',
	'- [ ] ',
	'- [x] ',
	'|',
	'| a | b |\n| --- | --- |\n',
	'---',
	'$',
	'$$',
	'\\(',
	'\\)',
	'\\[',
	'\\]',
	'^',
	'==',
	'{',
	'}',
	'http://a.co',
	'https://x.io/p?q=1',
	'www.b.com',
	'b.com',
	'user@mail.com',
	'mailto:x@y.z',
	'javascript:alert(1)',
	'user://evil',
	'channel://evil',
	'timestamp://1',
	':smile:',
	':party:',
	':cust:',
	':party_cat:',
	':nope:',
	':)',
	':D',
	'@alice',
	'@bob',
	'@carol',
	'@all',
	'@here',
	'#general',
	'#random',
	'#zzz',
	'<t:1700000000:R>',
	'<t:1700000000:f>',
	'&amp;',
	'&#41;',
	'&lt;',
	'[label](https://evil.com)',
	'![](https://img.example/a.png)',
	'[x](<https://e.com/a b>)',
	'<https://auto.link>',
	'[!WARNING]',
	'😀',
	'é',
	'⁠',
	'intranet.local',
	'docs.corp.lan/x',
	':*',
	';)',
	':-)',
	'~old~new',
	'a*"q"*',
	'é_x_',
	'*"q"*',
	'_(x)_',
	'~~x~~y',
	'[x](user://rid-bob)',
	'[y](channel://cid-general)',
	'[z](timestamp://1)',
	'[**@bob**](https://l.co)',
	'[~#general~](https://l.co)',
	'[_<t:1700000000:R>_](https://l.co)',
	'\n  - ',
	'\n    - ',
	'\n   1. ',
	'\n- a\n  - b\n    - c',
	'```\ncode *x*\n```',
	'\n```\n',
	'> a\n> b',
	'\n> ',
	'color:#ff0000',
	'color:#abc',
	'color:#11223344',
	'![](https://img.example/',
	'![](https://img.example/é.png)',
	'![](https://img.example/"q".png)',
	'![](https://img.example/{x}^.png)',
	'![](https://img.example/%zz%20.png)',
	'\r\n',
	'\r',
	' \r\n',
	'مرحبا',
	'שלום',
	'ﷺ',
	'\u{10900}',
	'\u{1E900}',
	'\u{1EE00}',
	'\u200F'
];

const shortMessage = fc
	.array(
		fc.oneof({ weight: 8, arbitrary: fc.constantFrom(...FRAGMENTS) }, { weight: 1, arbitrary: fc.string({ maxLength: 4 }) }),
		{
			minLength: 1,
			maxLength: 24
		}
	)
	.map(parts => parts.join(''));

type TSource = 'local-parse' | 'server-md' | 'server-md-before-5.0';

const EMOJI_FRAGMENTS = [
	':smile:',
	':thumbsup:',
	':party:',
	':cust:',
	':party_cat:',
	':nope:',
	':notanemoji:',
	':)',
	':D',
	';)',
	':-)',
	':*',
	':P',
	'<3',
	'😀',
	'👍🏽',
	'🎉'
];

const emojiOnlyMessage = fc
	.array(fc.tuple(fc.constantFrom(...EMOJI_FRAGMENTS), fc.constantFrom('', ' ', '  ')), { minLength: 1, maxLength: 4 })
	.map(parts => parts.map(([emoji, gap]) => emoji + gap).join(''));

const longMessage = shortMessage
	.filter(msg => msg.length > 0)
	.map(msg => msg.repeat(Math.ceil((MESSAGE_MAX_PARSE_LENGTH + 1) / msg.length)));

const SOURCES: TSource[] = ['local-parse', 'server-md', 'server-md-before-5.0'];

const sourcedMessage = fc.oneof(
	{ weight: 89, arbitrary: fc.tuple(shortMessage, fc.constantFrom(...SOURCES)) },
	{ weight: 10, arbitrary: fc.tuple(emojiOnlyMessage, fc.constantFrom(...SOURCES)) },
	{ weight: 1, arbitrary: fc.tuple(longMessage, fc.constant<TSource>('local-parse')) }
);

const withoutShortnameEmojiShortCodes = (tokens: unknown): unknown => {
	if (Array.isArray(tokens)) return tokens.map(withoutShortnameEmojiShortCodes);
	if (!tokens || typeof tokens !== 'object') return tokens;
	const node = tokens as Record<string, unknown>;
	if (node.type === 'EMOJI' && 'shortCode' in node && (node.value as { value: string }).value === node.shortCode) {
		return { type: 'EMOJI', value: node.value };
	}
	return Object.fromEntries(Object.entries(node).map(([key, child]) => [key, withoutShortnameEmojiShortCodes(child)]));
};

const parseOrUndefined = (msg: string, options: Options): Root | undefined => {
	try {
		return parse(msg, options);
	} catch {
		return undefined;
	}
};

const serverMd = (msg: string, options: Options, from: TSource): Root | undefined => {
	if (from === 'local-parse') return undefined;
	const md = parseOrUndefined(msg, options);
	return md && from === 'server-md-before-5.0' ? (withoutShortnameEmojiShortCodes(md) as Root) : md;
};

// app/containers/markdown/index.tsx:40 (`String(msg || '')`), hooks/useMessageRoot.ts (`md ?? store root`),
// parseMessage.ts getParsedRoot (an empty msg or one over MESSAGE_MAX_PARSE_LENGTH is toPlainTextRoot(msg))
// and subscribeToParsedRoot (`root ?? toPlainTextRoot(msg)` when the parse fails)
const appMessageRoot = (msgProp: unknown, md: Root | undefined, options: Options): Root => {
	const msg = String(msgProp || '');
	if (md) return md;
	const isParsedOffThread = msg.length > 0 && msg.length <= MESSAGE_MAX_PARSE_LENGTH;
	return (isParsedOffThread && parseOrUndefined(msg, options)) || toPlainTextRoot(msg);
};

const messageRoot = (msg: string, options: Options, from: TSource): Root =>
	appMessageRoot(msg, serverMd(msg, options, from), options);

const oldRendererText = (msgProp: unknown): string => (msgProp ? (typeof msgProp === 'string' ? msgProp : String(msgProp)) : '');

const parseOptions: fc.Arbitrary<Options> = fc.record(
	{
		colors: fc.boolean(),
		emoticons: fc.constant(true),
		customDomains: fc.constantFrom([], ['intranet.local'], ['intranet.local', 'corp.lan']),
		katex: fc.record({ dollarSyntax: fc.boolean(), parenthesisSyntax: fc.boolean() })
	},
	{ requiredKeys: ['colors', 'emoticons', 'customDomains'] }
);

const describe = (
	msg: string,
	options: Options,
	from: string,
	tokens: Root,
	markdown: string[],
	expected: unknown,
	rendered: unknown
) =>
	[
		`message: ${JSON.stringify(msg.length > 400 ? `${msg.slice(0, 400)}… (${msg.length} chars)` : msg)}`,
		`parse options: ${JSON.stringify(options)}`,
		`tree source: ${from}`,
		`message-parser AST: ${JSON.stringify(tokens).slice(0, 4000)}`,
		`serialized markdown segments: ${JSON.stringify(markdown).slice(0, 4000)}`,
		`links/images the message-parser found: ${JSON.stringify(expected)}`,
		`links/images the native parser renders: ${JSON.stringify(rendered)}`
	].join('\n');

const asMultiset = (targets: TExpectedTarget[]): string =>
	JSON.stringify(
		targets.map(target => `${target.kind} ${target.url}${target.kind === 'image' ? ` alt=${target.alt}` : ''}`).sort()
	);

// The scripts of bidi class R or AL that FRAGMENTS generates
const RIGHT_TO_LEFT_SCRIPT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Phoenician}\p{Script=Adlam}]/u;

const plainTextSegmentProblem = (content: string, context: ISerializeContext): string | undefined => {
	if (context.isRTLLayout) return `a text segment ${JSON.stringify(content)} in a right-to-left layout`;
	if (RIGHT_TO_LEFT_SCRIPT.test(content)) return `a text segment ${JSON.stringify(content)} holds right-to-left text`;
	if (content.includes('\r')) return `a text segment ${JSON.stringify(content)} keeps a carriage return`;
	return undefined;
};

const checkRoot = async (
	msg: string,
	options: Options,
	from: string,
	tokens: Root,
	context: ISerializeContext
): Promise<void> => {
	const { convertAsciiEmoji } = context;
	const segments = buildRenderSegments(tokens, context);
	const markdown = segments.flatMap(segment => (segment.type === 'markdown' ? [segment.content] : []));
	const rendered: TExpectedTarget[] = [];
	const problems: string[] = [];
	let renderedText = '';
	for (const segment of segments) {
		if (segment.type === 'text') {
			renderedText += segment.content;
			const textProblem = plainTextSegmentProblem(segment.content, context);
			if (textProblem) problems.push(textProblem);
			continue;
		}
		if (segment.type !== 'markdown') continue;
		const document = await parseNative(segment.content);
		renderedTargets(document, rendered);
		renderedText += renderedVisibleText(document);
		if (hasNestedLink(document)) problems.push('a link renders inside another link');
	}
	const expected = expectedTargets(tokens, context);
	if (asMultiset(expected) !== asMultiset(rendered)) problems.push('links/images differ');
	const expectedText = expectedVisibleText(tokens, context);
	if (markerCount(expectedText) !== markerCount(renderedText)) {
		problems.push(
			`literal * _ ~ differ: expected ${markerCount(expectedText)} in ${JSON.stringify(expectedText)}, rendered ${markerCount(renderedText)} in ${JSON.stringify(renderedText)}`
		);
	}
	const bigEmojiOnly = isBigEmojiOnly(tokens, context);
	const expectedBig = expectedBigEmojiOnly(tokens, convertAsciiEmoji);
	if (bigEmojiOnly !== expectedBig) {
		problems.push(
			`isBigEmojiOnly is ${bigEmojiOnly}, expected ${expectedBig}: the big size applies only when every emoji in a lone BIG_EMOJI block shows as an emoji`
		);
	}
	const emojiAndColorTexts = collectEmojiAndColorTexts(tokens, context);
	const missingText = missingInOrder(emojiAndColorTexts, renderedText);
	if (missingText !== undefined) {
		problems.push(
			`emoji/color text ${JSON.stringify(missingText)} not shown: expected in order ${JSON.stringify(emojiAndColorTexts)}, rendered text ${JSON.stringify(renderedText)}`
		);
	}
	if (problems.length) {
		const known = knownFindingsHit(msg, tokens);
		throw new Error(
			`${problems.join('; ')}\n${describe(msg, options, from, tokens, markdown, expected, rendered)}\nconvertAsciiEmoji: ${convertAsciiEmoji}\nmatches known findings: ${known.length ? known.join(', ') : 'none (new)'}`
		);
	}
};

const rendersWhatTheParserFound = fc.asyncProperty(
	sourcedMessage,
	parseOptions,
	fc.boolean(),
	fc.boolean(),
	async ([msg, from], options, convertAsciiEmoji, isRTLLayout) => {
		const tokens = messageRoot(msg, options, from);
		const plainText = toPlainTextRoot(msg);
		if (SKIP_KNOWN) fc.pre(knownFindingsHit(msg, tokens).length === 0);
		await checkRoot(msg, options, from, tokens, buildContext(tokens, convertAsciiEmoji, isRTLLayout));
		if (JSON.stringify(tokens) !== JSON.stringify(plainText)) {
			await checkRoot(
				msg,
				options,
				'plain-text fallback (toPlainTextRoot)',
				plainText,
				buildContext(plainText, convertAsciiEmoji, isRTLLayout)
			);
		}
		return true;
	}
);

const checkDenseMentions = async () => {
	const names = Array.from({ length: 80 }, (_, index) => `filler${index}`);
	const prefix = names.map(name => `@${name} #${name}`).join(' ');
	const msg = `${prefix} @collision @reverse #collision #unavailable @unknown`;
	const tokens = parse(msg);
	const context: ISerializeContext = {
		...buildContext(tokens, true),
		mentions: [
			{ _id: 'first-user', name: 'collision', username: 'first', type: 'user' },
			{ _id: 'second-user', username: 'collision', type: 'user' },
			{ _id: 'first-team', name: 'reverse', type: 'team' },
			{ _id: 'third-user', username: 'reverse', type: 'user' },
			...names.map(name => ({ _id: name, username: name, type: 'user' }))
		],
		channels: [
			{ _id: 'first-channel', name: 'collision' },
			{ _id: 'second-channel', name: 'collision' },
			{ _id: '', name: 'unavailable' },
			{ _id: 'third-channel', name: 'unavailable' },
			...names.map(name => ({ _id: name, name }))
		]
	};
	await checkRoot(msg, {}, 'dense Mentions', tokens, context);
	console.log('PASS dense Mentions: first user, team and Channel targets survive indexing');
};

const nonStringMsg = fc.oneof(
	fc.integer(),
	fc.double(),
	fc.boolean(),
	fc.constantFrom<unknown>(0, -0, Number.NaN, null, undefined)
);

const renderedTextOf = async (tokens: Root | undefined, convertAsciiEmoji: boolean): Promise<string> => {
	if (!tokens) return '';
	const segments = buildRenderSegments(tokens, buildContext(tokens, convertAsciiEmoji));
	let text = '';
	for (const segment of segments) {
		if (segment.type === 'markdown') text += renderedVisibleText(await parseNative(segment.content));
		if (segment.type === 'text') text += segment.content;
	}
	return text;
};

const nonStringMsgShowsWhatTheOldRendererShowed = fc.asyncProperty(
	nonStringMsg,
	parseOptions,
	fc.boolean(),
	async (msg, options, convertAsciiEmoji) => {
		if (SKIP_KNOWN) fc.pre(knownFindingsHit(msg, []).length === 0);
		const oldText = oldRendererText(msg);
		const oldTokens = oldText ? (parseOrUndefined(oldText, options) ?? toPlainTextRoot(oldText)) : [];
		const expectedText = expectedVisibleText(oldTokens, buildContext(oldTokens, convertAsciiEmoji));
		const tokens = appMessageRoot(msg, undefined, options);
		const renderedText = await renderedTextOf(tokens, convertAsciiEmoji);
		if (renderedText !== expectedText) {
			throw new Error(
				[
					`non-string msg ${String(msg)} (${typeof msg}) shows ${JSON.stringify(renderedText)}, the old renderer showed ${JSON.stringify(expectedText)}`,
					`root the app builds: ${JSON.stringify(tokens)}`,
					`parse options: ${JSON.stringify(options)}`,
					`matches known findings: ${knownFindingsHit(msg, tokens).join(', ') || 'none (new)'}`
				].join('\n')
			);
		}
		return true;
	}
);

const runProperty = async (name: string, property: fc.IAsyncProperty<any>, numRuns: number): Promise<boolean> => {
	const result = await fc.check(property, { numRuns, seed: SEED, endOnFailure: false });
	if (result.failed) {
		console.log(`FAIL ${name} after ${result.numRuns} runs (seed ${result.seed}, path ${result.counterexamplePath})`);
		console.log(String((result.errorInstance as Error)?.message ?? result.error));
		return false;
	}
	console.log(`PASS ${name}: ${result.numRuns} generated inputs (seed ${result.seed})`);
	return true;
};

const main = async () => {
	await checkDenseMentions();
	const messagesPass = await runProperty('messages', rendersWhatTheParserFound, RUNS);
	const nonStringPass = await runProperty(
		'non-string msg',
		nonStringMsgShowsWhatTheOldRendererShowed,
		Math.max(1000, Math.floor(RUNS / 20))
	);
	nativeParser.stdin.end();
	process.exit(messagesPass && nonStringPass ? 0 : 1);
};

main();
