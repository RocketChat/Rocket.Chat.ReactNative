import { type TAnyMessageModel } from '~/definitions/IMessage';
import { mergePendingMessages } from '../mergePendingMessages';

const at = (id: string, minute: number): TAnyMessageModel =>
	({ id, ts: new Date(Date.UTC(2026, 0, 1, 12, minute)) }) as TAnyMessageModel;

const ids = (messages: TAnyMessageModel[]) => messages.map(message => message.id);

describe('mergePendingMessages', () => {
	it('returns the window rows when nothing is pending', () => {
		const rows = [at('b', 2), at('a', 1)];

		expect(mergePendingMessages([], rows)).toBe(rows);
	});

	it('puts a pending message newer than every row at the Live Tail', () => {
		expect(ids(mergePendingMessages([at('upload', 3)], [at('b', 2), at('a', 1)]))).toEqual(['upload', 'b', 'a']);
	});

	it('places a pending message between rows by its timestamp', () => {
		expect(ids(mergePendingMessages([at('upload', 2)], [at('c', 3), at('a', 1)]))).toEqual(['c', 'upload', 'a']);
	});

	it('interleaves several pending messages, newest first', () => {
		const pending = [at('upload-2', 4), at('upload-1', 2)];
		const rows = [at('c', 5), at('b', 3), at('a', 1)];

		expect(ids(mergePendingMessages(pending, rows))).toEqual(['c', 'upload-2', 'b', 'upload-1', 'a']);
	});

	it('puts a pending message before a row with the same timestamp', () => {
		expect(ids(mergePendingMessages([at('upload', 2)], [at('b', 2), at('a', 1)]))).toEqual(['upload', 'b', 'a']);
	});

	it('leaves out pending messages older than the oldest loaded row', () => {
		expect(ids(mergePendingMessages([at('upload', 1)], [at('c', 3), at('b', 2)]))).toEqual(['c', 'b']);
	});

	it('shows pending messages in an empty room', () => {
		expect(ids(mergePendingMessages([at('upload-2', 2), at('upload-1', 1)], []))).toEqual(['upload-2', 'upload-1']);
	});
});
