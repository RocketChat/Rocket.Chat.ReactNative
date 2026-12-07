import { setVideoConfCall } from '../actions/videoConf';
import { mockedStore } from './mockedStore';
import { type ICallInfo } from './videoConf';

describe('test videoConf reducer', () => {
	const call1: ICallInfo = {
		callId: '123',
		rid: '123',
		action: 'accepted',
		uid: '123'
	};

	it('should return call1 after call addSettings action with call1 as parameter', () => {
		mockedStore.dispatch(setVideoConfCall(call1));
		const state = mockedStore.getState().videoConf;
		const call = state.calls.find(c => c.callId === call1.callId);
		expect(call).toEqual(call1);
	});

	it('should update call1 action', () => {
		mockedStore.dispatch(setVideoConfCall({ ...call1, action: 'confirmed' }));
		const state = mockedStore.getState().videoConf;
		const call = state.calls.find(c => c.callId === call1.callId);
		expect(call?.action).toEqual('confirmed');
	});
});
