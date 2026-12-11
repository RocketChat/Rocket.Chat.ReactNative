import { type IAttachment } from '~/definitions/IAttachment';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { mergePendingMessages } from '../mergePendingMessages';

const at = (id: string, minute: number): TAnyMessageModel =>
	({ id, ts: new Date(Date.UTC(2026, 0, 1, 12, minute)) }) as TAnyMessageModel;

const uploadOf = (id: string, minute: number, fileId: string): TAnyMessageModel =>
	({ ...at(id, minute), file: { _id: fileId } }) as TAnyMessageModel;

const sentWith = (id: string, minute: number, attachment: IAttachment): TAnyMessageModel =>
	({ ...at(id, minute), attachments: [attachment] }) as TAnyMessageModel;

const ids = (messages: TAnyMessageModel[]) => messages.map(message => message.id);

describe('mergePendingMessages', () => {
	it('returns the window rows when nothing is pending', () => {
		const rows = [at('b', 2), at('a', 1)];

		expect(mergePendingMessages({ sending: [], failed: [] }, rows)).toBe(rows);
	});

	it('keeps uploads still sending at the Live Tail, even when older than the newest row', () => {
		const sending = [at('upload-2', 1), at('upload-1', 0)];

		expect(ids(mergePendingMessages({ sending, failed: [] }, [at('b', 2), at('a', 1)]))).toEqual([
			'upload-2',
			'upload-1',
			'b',
			'a'
		]);
	});

	it('places a failed upload between rows by its timestamp', () => {
		expect(ids(mergePendingMessages({ sending: [], failed: [at('failed', 2)] }, [at('c', 3), at('a', 1)]))).toEqual([
			'c',
			'failed',
			'a'
		]);
	});

	it('interleaves several failed uploads, newest first', () => {
		const failed = [at('failed-2', 4), at('failed-1', 2)];
		const rows = [at('c', 5), at('b', 3), at('a', 1)];

		expect(ids(mergePendingMessages({ sending: [], failed }, rows))).toEqual(['c', 'failed-2', 'b', 'failed-1', 'a']);
	});

	it('puts a failed upload before a row with the same timestamp', () => {
		expect(ids(mergePendingMessages({ sending: [], failed: [at('failed', 2)] }, [at('b', 2), at('a', 1)]))).toEqual([
			'failed',
			'b',
			'a'
		]);
	});

	it('leaves out failed uploads older than the oldest loaded row', () => {
		expect(ids(mergePendingMessages({ sending: [], failed: [at('failed', 1)] }, [at('c', 3), at('b', 2)]))).toEqual(['c', 'b']);
	});

	it('shows sending and failed uploads in an empty room', () => {
		expect(ids(mergePendingMessages({ sending: [at('sending', 3)], failed: [at('failed', 1)] }, []))).toEqual([
			'sending',
			'failed'
		]);
	});

	it('drops an upload once its sent message is in the window, in the same list', () => {
		const sending = [uploadOf('upload-1', 3, 'file-1')];
		const rows = [sentWith('sent', 4, { title_link: '/file-upload/file-1/pic.jpg' }), at('a', 1)];

		expect(ids(mergePendingMessages({ sending, failed: [] }, rows))).toEqual(['sent', 'a']);
	});

	it('matches a sent message by its media url when its title link points at the downloaded copy', () => {
		const failed = [uploadOf('upload-1', 2, 'file-1')];
		const rows = [
			sentWith('sent', 4, { title_link: 'file:///documents/pic.jpg', video_url: '/file-upload/file-1/clip.mp4' }),
			at('a', 1)
		];

		expect(ids(mergePendingMessages({ sending: [], failed }, rows))).toEqual(['sent', 'a']);
	});

	it('keeps uploads whose file is not in any sent message', () => {
		const sending = [uploadOf('upload-2', 3, 'file-2'), at('upload-1', 2)];
		const rows = [sentWith('sent', 4, { title_link: '/file-upload/file-1/pic.jpg' })];

		expect(ids(mergePendingMessages({ sending, failed: [] }, rows))).toEqual(['upload-2', 'upload-1', 'sent']);
	});
});
