import { getFilePathAudio } from './getFilePathAudio';
import { getFilePath } from './handleMediaDownload';

const mockSettings: Record<string, unknown> = {};
jest.mock('../store/auxStore', () => ({
	store: {
		getState: () => ({
			server: { server: 'https://server.com' },
			settings: mockSettings,
			login: { user: { id: 'u1', token: 't1' } }
		})
	}
}));

const cachedAt = (url: string) => getFilePath({ type: 'audio', mimeType: 'audio/mpeg', urlToCache: url });
const pathOf = (audioUrl: string) => getFilePathAudio({ audioUrl, audioType: 'audio/mpeg' });

describe('getFilePathAudio', () => {
	afterEach(() => {
		Object.keys(mockSettings).forEach(key => delete mockSettings[key]);
	});

	it.each([
		['no CDN prefix', {}],
		['a CDN prefix', { CDN_PREFIX: 'https://cdn.server.com' }],
		['a CDN prefix without a scheme', { CDN_PREFIX: '//cdn.server.com' }],
		['protected files', { FileUpload_ProtectFiles: true }]
	])('finds a workspace upload with %s at its unhashed path', (_, settings) => {
		Object.assign(mockSettings, settings);
		expect(pathOf('/file-upload/abc/voice.mp3')).toBe(cachedAt('https://server.com/file-upload/abc/voice.mp3'));
		expect(pathOf('/file-upload/abc/voice.mp3')).toMatch(/\/abc\/voice\.mp3$/);
	});

	it('resolves a relative url without a leading slash against the server', () => {
		expect(pathOf('file-upload/abc/voice.mp3')).toMatch(/\/abc\/voice\.mp3$/);
	});

	it('keeps an absolute workspace url at its unhashed path', () => {
		expect(pathOf('https://server.com/file-upload/abc/voice.mp3')).toMatch(/\/abc\/voice\.mp3$/);
	});

	it('gives external audio a cache file per location', () => {
		const first = pathOf('https://a.com/x/voice.mp3');
		expect(first).toMatch(/\/x\/voice-[0-9a-f]{12}\.mp3$/);
		expect(pathOf('https://b.com/x/voice.mp3')).not.toBe(first);
	});

	it('falls back to the audio extension when the type is unknown', () => {
		expect(getFilePathAudio({ audioUrl: '/file-upload/abc/voice' })).toMatch(/\/abc\/voice\.mp3$/);
	});

	it('returns null without an audio url', () => {
		expect(getFilePathAudio({ audioUrl: undefined })).toBeNull();
	});
});
