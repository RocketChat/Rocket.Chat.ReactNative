import { keepDownloadedMedia } from '../keepDownloadedMedia';

describe('keepDownloadedMedia', () => {
	it.each(['image_url', 'audio_url', 'video_url'])(
		'takes the edited description and keeps the downloaded file when %s is the same',
		urlField => {
			const stored = [{ [urlField]: '/file-upload/1/media', title_link: 'file:///media', description: 'old' }];
			const incoming = [{ [urlField]: '/file-upload/1/media', title_link: '/file-upload/1/media', description: 'new' }];

			expect(keepDownloadedMedia(incoming, stored)).toEqual([
				{ [urlField]: '/file-upload/1/media', title_link: 'file:///media', description: 'new' }
			]);
		}
	);

	it('gives each attachment its own downloaded file when an edit reorders, removes and adds attachments', () => {
		const stored = [
			{ image_url: '/a.png', title_link: 'file:///a.png' },
			{ image_url: '/removed.png', title_link: 'file:///removed.png' },
			{ audio_url: '/b.mp3', title_link: 'file:///b.mp3' }
		];
		const incoming = [
			{ text: 'quote', message_link: 'https://open.rocket.chat/group/room?msg=1' },
			{ audio_url: '/b.mp3', title_link: '/b.mp3' },
			{ image_url: '/added.png', title_link: '/added.png' },
			{ image_url: '/a.png', title_link: '/a.png' }
		];

		expect(keepDownloadedMedia(incoming, stored)).toEqual([
			{ text: 'quote', message_link: 'https://open.rocket.chat/group/room?msg=1' },
			{ audio_url: '/b.mp3', title_link: 'file:///b.mp3' },
			{ image_url: '/added.png', title_link: '/added.png' },
			{ image_url: '/a.png', title_link: 'file:///a.png' }
		]);
	});

	it('keeps an encrypted attachment unlocked only when its decrypted file is on the device', () => {
		const stored = [
			{ image_url: '/a.png', title_link: 'file:///a.png', e2e: 'done' as const },
			{ image_url: '/b.png', title_link: '/b.png', e2e: 'done' as const }
		];
		const incoming = [
			{ image_url: '/a.png', title_link: '/a.png', e2e: 'pending' as const },
			{ image_url: '/b.png', title_link: '/b.png', e2e: 'pending' as const }
		];

		expect(keepDownloadedMedia(incoming, stored)).toEqual([
			{ image_url: '/a.png', title_link: 'file:///a.png', e2e: 'done' },
			{ image_url: '/b.png', title_link: '/b.png', e2e: 'pending' }
		]);
	});
});
