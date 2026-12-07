import { renderHook } from '@testing-library/react-native';
import { createStore } from 'zustand';

import { type RoomStore } from '~/views/RoomView/definitions';
import { useCloseBanner } from '../useCloseBanner';

const mockWrite = jest.fn((fn: () => Promise<void>) => fn());
jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: { active: { write: (fn: () => Promise<void>) => mockWrite(fn) } }
}));

const makeRoomStore = (room: unknown): RoomStore => createStore(() => ({ room })) as RoomStore;

describe('useCloseBanner', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('swallows write errors', async () => {
		mockWrite.mockRejectedValueOnce(new Error('boom'));
		const roomStore = makeRoomStore({ id: 'room-1', update: jest.fn() });
		const { result } = renderHook(() => useCloseBanner(roomStore));

		await expect(result.current()).resolves.toBeUndefined();
	});
});
