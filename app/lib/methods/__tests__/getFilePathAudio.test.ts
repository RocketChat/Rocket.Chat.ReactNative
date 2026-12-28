import { getFilePathAudio } from '../getFilePathAudio';

const mockSettings: Record<string, unknown> = {};
jest.mock('../../store/auxStore', () => ({
	store: {
		getState: () => ({
			server: { server: 'https://server.com' },
			settings: mockSettings,
			login: { user: { id: 'u1', token: 't1' } }
		})
	}
}));

const pathOf = (audioUrl: string, titleLink?: string) =>
	getFilePathAudio({ audio_url: audioUrl, audio_type: 'audio/mpeg', title_link: titleLink });

describe('getFilePathAudio', () => {
	afterEach(() => {
		Object.keys(mockSettings).forEach(key => delete mockSettings[key]);
	});

	it.each([
		['no CDN prefix', {}],
		['a CDN prefix', { CDN_PREFIX: 'https://cdn.server.com' }],
		['a CDN prefix without a scheme', { CDN_PREFIX: '//cdn.server.com' }],
		['protected files', { FileUpload_ProtectFiles: true }]
	])('finds an upload with %s at its unhashed path', (_, settings) => {
		Object.assign(mockSettings, settings);
		expect(pathOf('/file-upload/abc/voice.mp3')).toMatch(/\/abc\/voice\.mp3$/);
	});

	it('resolves a relative url without a leading slash against the server', () => {
		expect(pathOf('file-upload/abc/voice.mp3')).toMatch(/\/abc\/voice\.mp3$/);
	});

	it('gives external audio a cache file per location', () => {
		const first = pathOf('https://a.com/x/voice.mp3');
		expect(first).toMatch(/\/x\/voice-[0-9a-f]{12}\.mp3$/);
		expect(pathOf('https://b.com/x/voice.mp3')).not.toBe(first);
	});

	it('caches from the title_link the message downloads, not the audio url', () => {
		expect(pathOf('https://ext.com/id/voice.mp3', '/file-upload/id/voice.mp3')).toMatch(/\/id\/voice\.mp3$/);
	});

	it('ignores a local title_link written by older versions', () => {
		expect(pathOf('/file-upload/abc/voice.mp3', 'file:///documents/abc/voice.mp3')).toMatch(/\/abc\/voice\.mp3$/);
	});

	it('falls back to the audio extension when the type is unknown', () => {
		expect(getFilePathAudio({ audio_url: '/file-upload/abc/voice' })).toMatch(/\/abc\/voice\.mp3$/);
	});

	it('returns null without an audio url', () => {
		expect(getFilePathAudio({})).toBeNull();
	});
});
