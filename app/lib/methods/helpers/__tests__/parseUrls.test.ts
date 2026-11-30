import { type IUrl, type IUrlFromServer } from '~/definitions/IUrl';
import parseUrls from '../parseUrls';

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
		const [url] = parseUrls([
			{
				url: 'https://x.com/reactnative/status/1578332414145105921',
				meta: {
					oembedAuthorName: 'React Native',
					oembedHtml:
						'<blockquote class="twitter-tweet"><p lang="en" dir="ltr">We&#39;re happy to share that our website <a href="https://t.co/Msd34gULf5">https://t.co/Msd34gULf5</a> is now fully bilingual: Java &amp; <a href="https://x.com/hashtag/Kotlin?src=hash&amp;ref_src=twsrc%5Etfw">#Kotlin</a> 🚀<br><br>You will find snippets and examples in both languages side by side!<br><br>Kotlin makes for a more concise and more elegant experience when writing your native modules &amp; components.</p>&mdash; React Native (@reactnative) <a href="https://x.com/reactnative/status/1578332414145105921?ref_src=twsrc%5Etfw">October 7, 2022</a></blockquote>\n<script async src="https://platform.x.com/widgets.js" charset="utf-8"></script>\n\n'
				}
			}
		] as unknown as IUrlFromServer[]);
		expect(url.title).toBe('React Native');
		expect(url.description).toBe(
			"We're happy to share that our website https://t.co/Msd34gULf5 is now fully bilingual: Java & #Kotlin 🚀 You will find snippets and examples in both languages side by side! Kotlin makes for a more concise and more elegant experience when writing your native modules & components."
		);
	});

	it('decodes quote, angle bracket and hex entities in the oEmbed html text', () => {
		const [url] = parseUrls([
			{
				url: 'https://reactnative.dev/blog',
				meta: { oembedTitle: 'React Native Blog', oembedHtml: '<p>&quot;New Architecture&quot; &lt;3 &#x1F680;</p>' }
			}
		] as unknown as IUrlFromServer[]);
		expect(url.description).toBe('"New Architecture" <3 🚀');
	});

	it('uses the text of the whole oEmbed html when it has no paragraph', () => {
		const [url] = parseUrls([
			{
				url: 'https://reactnative.dev/blog',
				meta: { oembedTitle: 'React Native Blog', oembedHtml: '<div><b>Hello</b> world</div>' }
			}
		] as unknown as IUrlFromServer[]);
		expect(url.description).toBe('Hello world');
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
		const [url] = parseUrls([
			{ url: 'https://reactnative.dev/blog', meta: { oembedTitle: 'T', oembedHtml } }
		] as unknown as IUrlFromServer[]);
		expect(url.description).toBe(description);
	});

	it.each(['<', '<p>', '<script', '<!--', '<a title="'])('reads a huge oEmbed html made of unclosed %s quickly', fragment => {
		const start = Date.now();
		parseUrls([
			{ url: 'https://reactnative.dev/blog', meta: { oembedTitle: 'T', oembedHtml: fragment.repeat(200000) } }
		] as unknown as IUrlFromServer[]);
		expect(Date.now() - start).toBeLessThan(500);
	});

	it.each([
		['a word', `<p>${'word '.repeat(1200)}</p>`, `${'word '.repeat(999).trim()}`],
		['a tag', `<p>${'a'.repeat(4990)} <a href="https://x.com/hashtag/Kotlin">#Kotlin</a></p>`, 'a'.repeat(4990)]
	])('drops %s cut by the oEmbed html length cap', (_, oembedHtml, description) => {
		const [url] = parseUrls([
			{ url: 'https://x.com/reactnative/status/1', meta: { oembedTitle: 'T', oembedHtml } }
		] as unknown as IUrlFromServer[]);
		expect(url.description).toBe(description);
	});

	it.each([
		[
			'text without spaces',
			`<p lang="ja" dir="ltr">${'日本語のテキスト'.repeat(700)}</p>`,
			'日本語のテキスト'.repeat(700).slice(0, 4977)
		],
		[
			'a word right after a tag',
			`<div>${'a '.repeat(2480)}<p lang="en" dir="ltr">${'x'.repeat(200)}</p></div>`,
			`${'a '.repeat(2480)}${'x'.repeat(12)}`
		]
	])('keeps %s cut by the oEmbed html length cap without leaving markup', (_, oembedHtml, description) => {
		const [url] = parseUrls([
			{ url: 'https://x.com/reactnative/status/1', meta: { oembedTitle: 'T', oembedHtml } }
		] as unknown as IUrlFromServer[]);
		expect(url.description).toBe(description);
	});

	it('keeps the author as description when the oEmbed html carries no text', () => {
		const [url] = parseUrls([
			{
				url: 'https://www.youtube.com/watch?v=0ckOUBiuxVY',
				meta: {
					oembedTitle: 'React Conf 2024 Day 2',
					oembedAuthorName: 'React Conf',
					oembedHtml:
						'<iframe style="max-width: 100%;width:400px;height:225px" width="200" height="113" src="https://www.youtube.com/embed/0ckOUBiuxVY?feature=oembed" frameborder="0" allowfullscreen title="React Conf 2024 Day 2"></iframe>'
				}
			}
		] as unknown as IUrlFromServer[]);
		expect(url).toMatchObject({ title: 'React Conf 2024 Day 2', description: 'React Conf' });
	});

	it('does not repeat the author as description when it is already the title', () => {
		const [url] = parseUrls([
			{
				url: 'https://x.com/reactnative/status/1578332414145105921',
				meta: { oembedAuthorName: 'React Native' }
			}
		] as unknown as IUrlFromServer[]);
		expect(url.title).toBe('React Native');
		expect(url.description).toBeUndefined();
	});

	it('prefers og description over the oEmbed html text', () => {
		const [url] = parseUrls([
			{
				url: 'https://reactnative.dev',
				meta: { ogTitle: 'React Native', ogDescription: 'From og', oembedHtml: '<p>From oEmbed</p>' }
			}
		] as unknown as IUrlFromServer[]);
		expect(url.description).toBe('From og');
	});
});
