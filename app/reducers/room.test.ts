import { deleteRoom, forwardRoom, leaveRoom, removedRoom, roomRemovalFinished } from '../actions/room';
import { ERoomType } from '../definitions/ERoomType';
import { mockedStore } from './mockedStore';

describe('test room reducer', () => {
	it('counts a removal in flight after leaveRoom', () => {
		mockedStore.dispatch(leaveRoom(ERoomType.c, { rid: 'LEAVING' }));
		expect(mockedStore.getState().room.removalsInFlight).toEqual({ LEAVING: 1 });
	});

	it('counts a second removal in flight of the same room after deleteRoom', () => {
		mockedStore.dispatch(deleteRoom(ERoomType.c, { rid: 'LEAVING' }));
		expect(mockedStore.getState().room.removalsInFlight).toEqual({ LEAVING: 2 });
	});

	it('counts a removal in flight after forwardRoom', () => {
		mockedStore.dispatch(forwardRoom('FORWARDING', { roomId: 'FORWARDING' }));
		expect(mockedStore.getState().room.removalsInFlight).toEqual({ LEAVING: 2, FORWARDING: 1 });
	});

	it('keeps the removals in flight after removedRoom', () => {
		mockedStore.dispatch(removedRoom('LEAVING'));
		expect(mockedStore.getState().room.removalsInFlight).toEqual({ LEAVING: 2, FORWARDING: 1 });
	});

	it('ends one removal in flight per roomRemovalFinished', () => {
		mockedStore.dispatch(roomRemovalFinished('LEAVING'));
		expect(mockedStore.getState().room.removalsInFlight).toEqual({ LEAVING: 1, FORWARDING: 1 });

		mockedStore.dispatch(roomRemovalFinished('LEAVING'));
		mockedStore.dispatch(roomRemovalFinished('FORWARDING'));
		expect(mockedStore.getState().room.removalsInFlight).toEqual({});
	});

	it('ignores roomRemovalFinished for a room with no removal in flight', () => {
		mockedStore.dispatch(roomRemovalFinished('UNKNOWN'));
		expect(mockedStore.getState().room.removalsInFlight).toEqual({});
	});
});
