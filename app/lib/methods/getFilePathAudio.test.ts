import { getFilePathAudio } from './getFilePathAudio';
import { getFilePath } from './handleMediaDownload';
import { formatAttachmentUrl } from './helpers/formatAttachmentUrl';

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

const audioUrl = '/file-upload/abc/voice.mp3';
const hookPath = () =>
	getFilePath({
		type: 'audio',
		mimeType: 'audio/mpeg',
		urlToCache: formatAttachmentUrl(audioUrl, 'u1', 't1', 'https://server.com', audioUrl)
	});

describe('getFilePathAudio', () => {
	afterEach(() => {
		Object.keys(mockSettings).forEach(key => delete mockSettings[key]);
	});

	it.each([
		['no CDN prefix', {}],
		['a CDN prefix', { CDN_PREFIX: 'https://cdn.server.com' }],
		['a CDN prefix without a scheme', { CDN_PREFIX: '//cdn.server.com' }],
		['protected files', { FileUpload_ProtectFiles: true }]
	])('finds the file the message cached with %s', (_, settings) => {
		Object.assign(mockSettings, settings);
		const path = getFilePathAudio({ audioUrl, audioType: 'audio/mpeg' });
		expect(path).toBe(hookPath());
		expect(path).toMatch(/\/abc\/voice\.mp3$/);
	});
});
