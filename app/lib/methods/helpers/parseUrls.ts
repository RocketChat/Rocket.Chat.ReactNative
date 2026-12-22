import { type IUrl, type IUrlFromServer } from '~/definitions/IUrl';
import { buildImageURL } from './buildImageURL';

const toPositiveNumber = (value?: string): number | undefined => {
	const parsed = Number(value);
	return parsed > 0 && Number.isFinite(parsed) ? parsed : undefined;
};

const NAMED_ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	mdash: '—',
	ndash: '–',
	hellip: '…',
	lsquo: '‘',
	rsquo: '’',
	ldquo: '“',
	rdquo: '”'
};

const decodeEntities = (text: string): string =>
	text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
		if (entity[0] !== '#') {
			return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
		}
		const isHex = entity[1].toLowerCase() === 'x';
		const codePoint = parseInt(entity.slice(isHex ? 2 : 1), isHex ? 16 : 10);
		return codePoint > 0 && codePoint <= 0x10ffff && (codePoint < 0xd800 || codePoint > 0xdfff)
			? String.fromCodePoint(codePoint)
			: match;
	});

const MAX_OEMBED_HTML_LENGTH = 5000;
const TAG_BODY = String.raw`(?:"[^"]*"|'[^']*'|[^"'<>])*`;
const TAG = String.raw`<[a-z/!?]${TAG_BODY}>`;
const HIDDEN_TAG = 'script|style|noscript|template';
const HIDDEN_BLOCK_OR_TAG = new RegExp(
	String.raw`<!--[\s\S]*?(?:-->|$)|<(${HIDDEN_TAG})(?![\w-])[^>]*(?:>[\s\S]*?(?:<\/\1\s*>|$)|$)|(${TAG})`,
	'gi'
);
const ANY_TAG = new RegExp(TAG, 'gi');
const PARAGRAPH = new RegExp(String.raw`<p\b${TAG_BODY}>([\s\S]*?)(?:<\/p\s*>|$)`, 'gi');
const BLOCK_TAG = new RegExp(String.raw`<\/?(?:br|p|div|li|ul|ol|blockquote|h[1-6]|tr|td|th)\b${TAG_BODY}>`, 'gi');
const UNFINISHED_TAG = new RegExp(String.raw`<(?:[a-z/!?]${TAG_BODY}(?:"[^"]*|'[^']*)?)?$`, 'i');
const HIGH_SURROGATE_AT_END = /[\ud800-\udbff]$/;
const ENTITY_AT_END = /&#?\w{0,32}$/;

const cutHtml = (html: string): string => {
	const cut = html.slice(0, MAX_OEMBED_HTML_LENGTH);
	if (HIGH_SURROGATE_AT_END.test(cut)) {
		return cut.slice(0, -1);
	}
	const entity = ENTITY_AT_END.exec(cut);
	const entityGoesOn = entity?.[0] === '&' ? /[\w#]/ : /[\w;]/;
	return entity && entityGoesOn.test(html[MAX_OEMBED_HTML_LENGTH]) ? cut.slice(0, entity.index) : cut;
};

const removeHiddenBlocks = (html: string): string =>
	html.replace(HIDDEN_BLOCK_OR_TAG, (_match, _hiddenTag, tag: string = '') => tag);

const removeCutTag = (markup: string): string => {
	const cutTagStart = markup.replace(ANY_TAG, tag => '>'.repeat(tag.length)).search(UNFINISHED_TAG);
	return cutTagStart < 0 ? markup : markup.slice(0, cutTagStart);
};

const getOembedText = (html = ''): string => {
	const isCut = html.length > MAX_OEMBED_HTML_LENGTH;
	const visibleMarkup = removeHiddenBlocks(isCut ? cutHtml(html) : html);
	const markup = isCut ? removeCutTag(visibleMarkup) : visibleMarkup;
	const paragraphs = Array.from(markup.matchAll(PARAGRAPH), ([, content]) => content);
	const text = (paragraphs.length ? paragraphs.join(' ') : markup).replace(BLOCK_TAG, ' ').replace(ANY_TAG, '');
	return decodeEntities(text).replace(/\s+/g, ' ').trim();
};

export default (urls: IUrlFromServer[]): IUrl[] =>
	urls
		.filter((url: IUrlFromServer) => (url.meta && !url.ignoreParse) || typeof (url as IUrl)._id === 'number')
		.map((url: IUrlFromServer, index) => {
			if (!(url.meta && !url.ignoreParse)) {
				return url as unknown as IUrl;
			}
			const tmp: IUrl = {} as any;
			const { meta } = url;
			tmp._id = index;
			tmp.title = meta.ogTitle || meta.twitterTitle || meta.title || meta.pageTitle || meta.oembedTitle || meta.oembedAuthorName;
			tmp.description =
				meta.ogDescription ||
				meta.twitterDescription ||
				meta.description ||
				getOembedText(meta.oembedHtml) ||
				(meta.oembedAuthorName !== tmp.title ? meta.oembedAuthorName : undefined);
			let decodedOgImage;
			if (meta.ogImage) {
				decodedOgImage = meta.ogImage.replace(/&amp;/g, '&');
			}
			tmp.image = decodedOgImage || meta.twitterImage || meta.oembedThumbnailUrl;
			if (tmp.image) {
				tmp.image = buildImageURL(url.url, tmp.image);
			}
			const imageWidth = toPositiveNumber(meta.ogImageWidth);
			const imageHeight = toPositiveNumber(meta.ogImageHeight);
			if (decodedOgImage && imageWidth && imageHeight) {
				tmp.imageWidth = imageWidth;
				tmp.imageHeight = imageHeight;
			}
			tmp.url = url.url;
			return tmp;
		});
