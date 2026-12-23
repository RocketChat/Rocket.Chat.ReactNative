import { getAttachmentDownload } from '../attachmentDownload';

const mockSettings: Record<string, unknown> = {};
jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: () => ({ settings: mockSettings }) }
}));

const credentials = { userId: 'u1', token: 't1', server: 'https://server.com' };

describe('getAttachmentDownload', () => {
	afterEach(() => {
		Object.keys(mockSettings).forEach(key => delete mockSettings[key]);
	});

	it('keys a relative url by itself, whether or not CDN_PREFIX has loaded', () => {
		const file = { image_url: '/api/apps/public/x/img.png' };
		const before = getAttachmentDownload(file, credentials);
		mockSettings.CDN_PREFIX = 'https://cdn.server.com';
		const after = getAttachmentDownload(file, credentials);

		expect(before.url).toBe('https://server.com/api/apps/public/x/img.png');
		expect(after.url).toBe('https://cdn.server.com/api/apps/public/x/img.png');
		expect(after.cacheKey).toBe(before.cacheKey);
		expect(before.cacheKey).toBe('/api/apps/public/x/img.png');
	});

	it('keys a relative url without a leading slash like one with it', () => {
		expect(getAttachmentDownload({ audio_url: 'file-upload/abc/v.mp3' }, credentials).cacheKey).toBe('/file-upload/abc/v.mp3');
	});

	it('downloads from the stored title_link and keys by it', () => {
		const result = getAttachmentDownload(
			{ audio_url: 'https://ext.com/id/v.mp3', title_link: '/file-upload/id/v.mp3' },
			credentials
		);
		expect(result.url).toBe('https://server.com/file-upload/id/v.mp3');
		expect(result.cacheKey).toBe('/file-upload/id/v.mp3');
	});

	it('ignores a local title_link written by older versions', () => {
		const result = getAttachmentDownload(
			{ video_url: '/file-upload/id/v.mp4', title_link: 'file:///documents/id/v.mp4' },
			credentials
		);
		expect(result.cacheKey).toBe('/file-upload/id/v.mp4');
	});

	it('keys an absolute url by the url it downloads', () => {
		const result = getAttachmentDownload({ image_url: 'https://a.com/file-upload/images/logo.png' }, credentials);
		expect(result.cacheKey).toBe(result.url);
		expect(result.url).toBe('https://a.com/file-upload/images/logo.png');
	});
});
