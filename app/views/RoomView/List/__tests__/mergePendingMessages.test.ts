import { type TAnyMessageModel } from '~/definitions/IMessage';
import { mergePendingMessages } from '../mergePendingMessages';

const at = (id: string, minute: number): TAnyMessageModel =>
	({ id, ts: new Date(Date.UTC(2026, 0, 1, 12, minute)) }) as TAnyMessageModel;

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
});
