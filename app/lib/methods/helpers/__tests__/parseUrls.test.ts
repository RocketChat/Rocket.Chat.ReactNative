import { type IUrl, type IUrlFromServer } from '~/definitions/IUrl';
import parseUrls from '../parseUrls';

const parseMeta = (meta: Partial<IUrlFromServer['meta']>) =>
	parseUrls([{ url: 'https://x.com/reactnative/status/1', meta } as IUrlFromServer])[0];

const tmpImageValidLink = {
	urls: [
		{
			url: 'https://meet.google.com/cbr-hysk-azn?pli=1&authuser=1',
			meta: {
				pageTitle: 'Meet',
				description:
					'Real-time meetings by Google. Using your browser, share your video, desktop, and presentations with teammates and customers.',
				twitterCard: 'summary',
				ogUrl: 'https://meet.google.com',
				ogType: 'website',
				ogTitle: 'Meet',
				ogDescription:
					'Real-time meetings by Google. Using your browser, share your video, desktop, and presentations with teammates and customers.',
				ogImage: 'https://fonts.gstatic.com/s/i/productlogos/meet_2020q4/v1/web-96dp/logo_meet_2020q4_color_2x_web_96dp.png'
			},
			headers: {
				contentType: 'text/html; charset=utf-8'
			},
			parsedUrl: {
				host: 'meet.google.com',
				hash: null,
				pathname: '/cbr-hysk-azn',
				protocol: 'https:',
				port: null,
				query: 'pli=1&authuser=1',
				search: '?pli=1&authuser=1',
				hostname: 'meet.google.com'
			}
		}
	],
	expectedResult: [
		{
			_id: 0,
			title: 'Meet',
			description:
				'Real-time meetings by Google. Using your browser, share your video, desktop, and presentations with teammates and customers.',
			image: 'https://fonts.gstatic.com/s/i/productlogos/meet_2020q4/v1/web-96dp/logo_meet_2020q4_color_2x_web_96dp.png',
			url: 'https://meet.google.com/cbr-hysk-azn?pli=1&authuser=1'
		}
	]
} as { urls: IUrlFromServer[]; expectedResult: IUrl[] };

const tmpImagePointingToAnAsset = {
	urls: [
		{
			url: 'https://open.rocket.chat/',
			meta: {
				pageTitle: 'Rocket.Chat',
				msapplicationTileImage: 'assets/tile_144.png',
				msapplicationConfig: 'images/browserconfig.xml',
				ogImage: 'assets/favicon_512.png',
				twitterImage: 'assets/favicon_512.png',
				appleMobileWebAppTitle: 'Rocket.Chat',
				fbAppId: '835103589938459'
			},
			headers: {
				contentType: 'text/html; charset=utf-8'
			}
		}
	],
	expectedResult: [
		{
			_id: 0,
			title: 'Rocket.Chat',
			image: 'https://open.rocket.chat/assets/favicon_512.png',
			url: 'https://open.rocket.chat/'
		}
	]
} as unknown as { urls: IUrlFromServer[]; expectedResult: IUrl[] };

const tmpImagePointingToAnAssetThatStartsWithSlashWithoutParsedUrl = {
	urls: [
		{
			url: 'https://open.rocket.chat/',
			meta: {
				pageTitle: 'Rocket.Chat',
				msapplicationTileImage: 'assets/tile_144.png',
				msapplicationConfig: 'images/browserconfig.xml',
				ogImage: '/assets/favicon_512.png',
				twitterImage: '/assets/favicon_512.png',
				appleMobileWebAppTitle: 'Rocket.Chat',
				fbAppId: '835103589938459'
			},
			headers: {
				contentType: 'text/html; charset=utf-8'
			}
		}
	],
	expectedResult: [
		{
			_id: 0,
			title: 'Rocket.Chat',
			image: 'https://open.rocket.chat/assets/favicon_512.png',
			url: 'https://open.rocket.chat/'
		}
	]
} as unknown as { urls: IUrlFromServer[]; expectedResult: IUrl[] };

const tmpImagePointingToAnAssetThatStartsWithSlashWithParsedUrl = {
	urls: [
		{
			url: 'https://open.rocket.chat/',
			meta: {
				pageTitle: 'Rocket.Chat',
				msapplicationTileImage: 'assets/tile_144.png',
				msapplicationConfig: 'images/browserconfig.xml',
				ogImage: '/assets/favicon_512.png',
				twitterImage: '/assets/favicon_512.png',
				appleMobileWebAppTitle: 'Rocket.Chat',
				fbAppId: '835103589938459'
			},
			headers: {
				contentType: 'text/html; charset=utf-8'
			},
			parsedUrl: {
				hash: '',
				host: 'open.rocket.chat',
				hostname: 'open.rocket.chat',
				pathname: '/',
				port: '',
				protocol: 'https:',
				search: '',
				query: 'pli=1&authuser=1'
			}
		}
	],
	expectedResult: [
		{
			_id: 0,
			title: 'Rocket.Chat',
			image: 'https://open.rocket.chat/assets/favicon_512.png',
			url: 'https://open.rocket.chat/'
		}
	]
} as unknown as { urls: IUrlFromServer[]; expectedResult: IUrl[] };

const tmpImagePointingToAnAssetThatStartsWithDoubleSlashWithParsedUrl = {
	urls: [
		{
			url: 'https://open.rocket.chat/',
			meta: {
				pageTitle: 'Rocket.Chat',
				msapplicationTileImage: 'assets/tile_144.png',
				msapplicationConfig: 'images/browserconfig.xml',
				ogImage: '//assets/favicon_512.png',
				twitterImage: '//assets/favicon_512.png',
				appleMobileWebAppTitle: 'Rocket.Chat',
				fbAppId: '835103589938459'
			},
			headers: {
				contentType: 'text/html; charset=utf-8'
			},
			parsedUrl: {
				host: 'open.rocket.chat',
				hash: null,
				protocol: 'https:',
				port: null,
				hostname: 'open.rocket.chat'
			}
		}
	],
	expectedResult: [
		{
			_id: 0,
			title: 'Rocket.Chat',
			image: 'https://open.rocket.chat/assets/favicon_512.png',
			url: 'https://open.rocket.chat/'
		}
	]
} as unknown as { urls: IUrlFromServer[]; expectedResult: IUrl[] };

const tmpImagePointingToAnAssetThatStartsWithDoubleSlashWithoutParsedUrl = {
	urls: [
		{
			url: 'https://open.rocket.chat/',
			meta: {
				pageTitle: 'Rocket.Chat',
				msapplicationTileImage: 'assets/tile_144.png',
				msapplicationConfig: 'images/browserconfig.xml',
				ogImage: '//assets/favicon_512.png',
				twitterImage: '//assets/favicon_512.png',
				appleMobileWebAppTitle: 'Rocket.Chat',
				fbAppId: '835103589938459'
			},
			headers: {
				contentType: 'text/html; charset=utf-8'
			}
		}
	],
	expectedResult: [
		{
			_id: 0,
			title: 'Rocket.Chat',
			image: 'https://open.rocket.chat/assets/favicon_512.png',
			url: 'https://open.rocket.chat/'
		}
	]
} as unknown as { urls: IUrlFromServer[]; expectedResult: IUrl[] };

describe('parseUrls function', () => {
	it('test when a tmp.image is a valid link', () => {
		const result = parseUrls(tmpImageValidLink.urls);
		expect(result).toEqual(tmpImageValidLink.expectedResult);
	});

	it('test when a tmp.image is assets/favicon_512.png', () => {
		const result = parseUrls(tmpImagePointingToAnAsset.urls);
		expect(result).toEqual(tmpImagePointingToAnAsset.expectedResult);
	});

	it('test when a tmp.image is /assets/favicon_512.png and url with parsedUrl, parsedUrl.protocol and parsedUrl.host', () => {
		const result = parseUrls(tmpImagePointingToAnAssetThatStartsWithSlashWithParsedUrl.urls);
		expect(result).toEqual(tmpImagePointingToAnAssetThatStartsWithSlashWithParsedUrl.expectedResult);
	});

	it('test when a tmp.image is /assets/favicon_512.png and url without parsedUrl', () => {
		const result = parseUrls(tmpImagePointingToAnAssetThatStartsWithSlashWithoutParsedUrl.urls);
		expect(result).toEqual(tmpImagePointingToAnAssetThatStartsWithSlashWithoutParsedUrl.expectedResult);
	});

	it('test when a tmp.image is //assets/favicon_512.png and url with parsedUrl', () => {
		const result = parseUrls(tmpImagePointingToAnAssetThatStartsWithDoubleSlashWithParsedUrl.urls);
		expect(result).toEqual(tmpImagePointingToAnAssetThatStartsWithDoubleSlashWithParsedUrl.expectedResult);
	});

	it('test when a tmp.image is //assets/favicon_512.png and url without parsedUrl', () => {
		const result = parseUrls(tmpImagePointingToAnAssetThatStartsWithDoubleSlashWithoutParsedUrl.urls);
		expect(result).toEqual(tmpImagePointingToAnAssetThatStartsWithDoubleSlashWithoutParsedUrl.expectedResult);
	});

	it('keeps og image dimensions when the og image is the preview image', () => {
		const [url] = parseUrls([
			{
				url: 'https://github.com/RocketChat/Rocket.Chat.ReactNative/pull/7707',
				meta: { ogImage: 'https://opengraph.githubassets.com/pr.png', ogImageWidth: '1200', ogImageHeight: '600' }
			}
		] as unknown as IUrlFromServer[]);
		expect(url).toMatchObject({ image: 'https://opengraph.githubassets.com/pr.png', imageWidth: 1200, imageHeight: 600 });
	});

	it('drops og image dimensions when the preview image comes from another tag', () => {
		const [url] = parseUrls([
			{
				url: 'https://rocket.chat',
				meta: { twitterImage: 'https://rocket.chat/twitter.png', ogImageWidth: '1200', ogImageHeight: '600' }
			}
		] as unknown as IUrlFromServer[]);
		expect(url.imageWidth).toBeUndefined();
		expect(url.imageHeight).toBeUndefined();
	});

	it('drops og image dimensions that are not positive numbers', () => {
		const [url] = parseUrls([
			{
				url: 'https://rocket.chat',
				meta: { ogImage: 'https://rocket.chat/og.png', ogImageWidth: 'auto', ogImageHeight: '0' }
			}
		] as unknown as IUrlFromServer[]);
		expect(url.imageWidth).toBeUndefined();
		expect(url.imageHeight).toBeUndefined();
	});

	it('shows the post text and author of a rich oEmbed preview such as an X post', () => {
		const url = parseMeta({
			oembedAuthorName: 'React Native',
			oembedHtml:
				'<blockquote class="twitter-tweet"><p lang="en" dir="ltr">We&#39;re happy to share that our website <a href="https://t.co/Msd34gULf5">https://t.co/Msd34gULf5</a> is now fully bilingual: Java &amp; <a href="https://x.com/hashtag/Kotlin?src=hash&amp;ref_src=twsrc%5Etfw">#Kotlin</a> 🚀<br><br>You will find snippets and examples in both languages side by side!<br><br>Kotlin makes for a more concise and more elegant experience when writing your native modules &amp; components.</p>&mdash; React Native (@reactnative) <a href="https://x.com/reactnative/status/1578332414145105921?ref_src=twsrc%5Etfw">October 7, 2022</a></blockquote>\n<script async src="https://platform.x.com/widgets.js" charset="utf-8"></script>\n\n'
		});
		expect(url.title).toBe('React Native');
		expect(url.description).toBe(
			"We're happy to share that our website https://t.co/Msd34gULf5 is now fully bilingual: Java & #Kotlin 🚀 You will find snippets and examples in both languages side by side! Kotlin makes for a more concise and more elegant experience when writing your native modules & components."
		);
	});

	it('decodes quote, angle bracket and hex entities in the oEmbed html text', () => {
		expect(parseMeta({ oembedHtml: '<p>&quot;New Architecture&quot; &lt;3 &#x1F680;</p>' }).description).toBe(
			'"New Architecture" <3 🚀'
		);
	});

	it('uses the text of the whole oEmbed html when it has no paragraph', () => {
		expect(parseMeta({ oembedHtml: '<div><b>Hello</b> world</div>' }).description).toBe('Hello world');
	});

	it.each([
		['a link inside a sentence', '<p>Read <a href="https://example.com">this</a>.</p>', 'Read this.'],
		['an inline tag inside a word', '<p>un<strong>break</strong>able</p>', 'unbreakable'],
		[
			'line breaks and block boundaries',
			'<div>first<br>second</div><div>third</div><ul><li>a</li><li>b</li></ul>',
			'first second third a b'
		],
		[
			'noscript, template and comments',
			'<p>shown<noscript>fallback</noscript><template>tpl</template><!-- a > b --></p>',
			'shown'
		],
		['a > inside a quoted attribute', '<p><a title="a>b">x</a></p>', 'x'],
		['a < that is not a tag', '<div>1 < 2</div>', '1 < 2'],
		['a lone surrogate entity', '<p>a&#xD800;b</p>', 'a&#xD800;b']
	])('reads the oEmbed html text with %s', (_, oembedHtml, description) => {
		expect(parseMeta({ oembedHtml }).description).toBe(description);
	});

	it('caps the text of a huge oEmbed html', () => {
		expect(parseMeta({ oembedHtml: 'a'.repeat(200000) }).description).toHaveLength(5000);
	});

	it.each([
		['words', `<p>${'word '.repeat(1200)}</p>`, 'word '.repeat(1200)],
		['text without spaces', `<p lang="ja" dir="ltr">${'日本語のテキスト'.repeat(700)}</p>`, '日本語のテキスト'.repeat(700)],
		[
			'a word right after a tag',
			`<div>${'a '.repeat(2480)}<span lang="en" dir="ltr">${'x'.repeat(200)}</span></div>`,
			`${'a '.repeat(2480)}${'x'.repeat(200)}`
		],
		['a paragraph after an empty one', `<p></p><p>${'b '.repeat(3000)}</p>`, 'b '.repeat(3000)],
		['a tag', `<p>${'a'.repeat(4990)} <a href="https://x.com/hashtag/Kotlin">#Kotlin</a></p>`, `${'a'.repeat(4990)} #Kotlin`],
		['a lone <', `<p>${'a'.repeat(4996)}<b>c</b></p>`, `${'a'.repeat(4996)}c`],
		['a quoted attribute holding >', `<p>${'a'.repeat(4980)} <a title="Tom > Jerry">c</a></p>`, `${'a'.repeat(4980)} c`],
		['an entity right after a tag', `<p>${'a'.repeat(4990)} <b>&quot;c&quot;</b></p>`, `${'a'.repeat(4990)} "c"`],
		['an emoji', `<p>${'a'.repeat(4996)}🚀🚀</p>`, `${'a'.repeat(4996)}🚀🚀`],
		['a hex entity', `<p>${'a'.repeat(4996)}&#x1F680;</p>`, `${'a'.repeat(4996)}🚀`],
		['a decimal entity', `<p>${'a'.repeat(4993)}&#123;</p>`, `${'a'.repeat(4993)}{`],
		['a named entity before its semicolon', `<p>${'a'.repeat(4993)}&amp;</p>`, `${'a'.repeat(4993)}&`],
		['a single quoted attribute', `<p>${'a'.repeat(4980)} <a title='${'b '.repeat(30)}'>c</a></p>`, `${'a'.repeat(4980)} c`],
		['a closing tag', `<p>${'a'.repeat(4995)}</p><div>more</div>`, 'a'.repeat(4995)],
		['a comment', `<div>${'a'.repeat(4993)}<!-- c --></div>`, 'a'.repeat(4993)]
	])('keeps %s cut by the oEmbed html length cap without leaving markup', (_, oembedHtml, sourceText) => {
		const { description = '' } = parseMeta({ oembedHtml });
		const visibleText = sourceText.trim();
		expect(visibleText.slice(0, description.length)).toBe(description);
		expect(description.length).toBeGreaterThanOrEqual(visibleText.length - (oembedHtml.length - 5000));
		expect(description).not.toMatch(/[\ud800-\udbff]$/);
	});

	it.each([
		[
			'an & word, when the cut falls in a later script',
			`<p>I work at AT&T</p><script>${'x'.repeat(6000)}</script>`,
			'I work at AT&T'
		],
		['an & word, when the cut falls in a later block', `<p>Join our Q&A</p><div>${'y'.repeat(6000)}</div>`, 'Join our Q&A'],
		[
			'an & word, when the cut falls in the tag after it',
			`<p>${'a '.repeat(2490)}Q&A<a href="https://t.co/x">link</a></p>`,
			`${'a '.repeat(2490)}Q&A`
		],
		['a < that starts no tag', `<p>1 < 2</p><div>${'y'.repeat(6000)}</div>`, '1 < 2'],
		['a < that starts an unfinished tag', `<p>1 <b and more</p><div>${'y'.repeat(6000)}</div>`, '1 <b and more'],
		['an & word right before the cut', `<p>${'a'.repeat(4992)} AT&T more</p>`, `${'a'.repeat(4992)} AT&T`],
		['the text before an & and a long word', `<p>intro Q&${'a'.repeat(6000)}</p>`, `intro Q&${'a'.repeat(4980)}`],
		['an & word followed by a # at the cut', `<p>${'a'.repeat(4993)} Q&A#1 more</p>`, `${'a'.repeat(4993)} Q&A`],
		[
			'the text after a script holding an open quote',
			`<p>Hi</p><script>s='<b title="'</script><p>${'v '.repeat(3000)}</p>`,
			`Hi ${'v '.repeat(100)}`
		],
		[
			'the text after a script with an apostrophe in an unquoted attribute',
			"<div>Hi</div><script data-x=don't>var a='x'</script><p>Visible</p>",
			'Visible'
		]
	])('keeps %s untouched when the oEmbed html is cut', (_, oembedHtml, text) => {
		const { description = '' } = parseMeta({ oembedHtml });
		expect(description.slice(0, text.length)).toBe(text);
	});

	it.each([
		['an unquoted attribute with an apostrophe', "<div>Hi</div><script data-x=don't>var secret = 1;</script>"],
		['an unclosed double quote', '<div>Hi</div><script src="x>var secret = 1;</script>'],
		['an unclosed single quote', "<div>Hi</div><style media='x>.secret{}"],
		['an unclosed comment', '<div>Hi</div><!-- var secret = 1;'],
		['an unfinished open tag', '<div>Hi</div><script src=x'],
		['a quoted attribute holding a closing script tag', '<div>Hi</div><script x="a></script>">var secret = 1;</script>'],
		['a quoted attribute holding a closing style tag', "<div>Hi</div><style x='a></style>'>.secret{}</style>"],
		['a space before a quoted attribute', '<div>Hi</div><script x= "a></script>">var secret = 1;</script>'],
		['a line break before a quoted attribute', "<div>Hi</div><style x=\n'a></style>'>.secret{}</style>"]
	])('hides a script, style or comment opened with %s in the oEmbed html', (_, oembedHtml) => {
		expect(parseMeta({ oembedHtml }).description).toBe('Hi');
	});

	it('hides a script cut by the oEmbed html length cap', () => {
		expect(
			parseMeta({ oembedHtml: `<div>Hello world</div><script>${'var secret = 1; '.repeat(400)}</script>` }).description
		).toBe('Hello world');
	});

	it.each([
		['a custom element named like a hidden tag', '<div>Before</div><template-card>Card</template-card>', 'Before Card'],
		['a comment opener inside a quoted attribute', '<p>One <a title="<!--">x</a>', 'One x'],
		['a < inside a quoted attribute', '<p>One <a title="Love </3">x</a>', 'One x']
	])('keeps the text after %s when the oEmbed html is cut', (_, start, text) => {
		const { description } = parseMeta({ oembedHtml: `${start} ${'a '.repeat(2500)}</p>` });
		expect(description?.startsWith(`${text} a a`)).toBe(true);
	});

	it.each([
		['an & in its last word', '<p>I work at AT&T', 'I work at AT&T'],
		[
			'an apostrophe in an unquoted attribute',
			"<p>Hi there</p><img alt=Don't src=x.png><p>Second para</p>",
			'Hi there Second para'
		],
		['a comment opener inside a quoted attribute', '<p>One</p><a title="<!--">x</a><p>Two</p>', 'One Two'],
		['a single quoted attribute', "<p>One <a title='x>y'>y</a></p>", 'One y'],
		['an unfinished tag at its end', '<div>1 <b', '1 <b'],
		['exactly the length cap', `<div>${'a'.repeat(4992)} <b`, `${'a'.repeat(4992)} <b`],
		['a < inside a quoted attribute', '<iframe title="Love </3"></iframe><div>After</div>', 'After'],
		['a raw & as its last word', '<div>Ask me</div> Q&A', 'Ask me Q&A'],
		[
			'a custom element named like a hidden tag',
			'<div>Before</div><template-card>Card</template-card><div>After</div>',
			'Before Card After'
		]
	])('keeps the text of an oEmbed html under the length cap with %s', (_, oembedHtml, description) => {
		expect(parseMeta({ oembedHtml }).description).toBe(description);
	});

	it('keeps the author as description when the oEmbed html carries no text', () => {
		const url = parseMeta({
			oembedTitle: 'React Conf 2024 Day 2',
			oembedAuthorName: 'React Conf',
			oembedHtml:
				'<iframe style="max-width: 100%;width:400px;height:225px" width="200" height="113" src="https://www.youtube.com/embed/0ckOUBiuxVY?feature=oembed" frameborder="0" allowfullscreen title="React Conf 2024 Day 2"></iframe>'
		});
		expect(url).toMatchObject({ title: 'React Conf 2024 Day 2', description: 'React Conf' });
	});

	it('does not repeat the author as description when it is already the title', () => {
		const url = parseMeta({ oembedAuthorName: 'React Native' });
		expect(url.title).toBe('React Native');
		expect(url.description).toBeUndefined();
	});

	it('prefers og description over the oEmbed html text', () => {
		expect(parseMeta({ ogTitle: 'React Native', ogDescription: 'From og', oembedHtml: '<p>From oEmbed</p>' }).description).toBe(
			'From og'
		);
	});
});
