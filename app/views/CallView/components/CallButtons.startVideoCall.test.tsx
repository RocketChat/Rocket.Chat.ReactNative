import { act, fireEvent, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';
import RNCallKeep from 'react-native-callkeep';

import { mockedStore } from '~/reducers/mockedStore';
import { useCallStore } from '~/lib/services/voip/useCallStore';
import { showActionSheetRef } from '~/containers/ActionSheet/Provider';
import { showConfirmationAlert } from '~/lib/methods/helpers/info';
import { CallButtons } from './CallButtons';

jest.mock('../useCallLayoutMode', () => ({
	useCallLayoutMode: jest.fn(() => ({ layoutMode: 'narrow' }))
}));

jest.mock('~/containers/ActionSheet/Provider', () => ({
	showActionSheetRef: jest.fn(),
	hideActionSheetRef: jest.fn()
}));

const mockStartCall = jest.fn();
jest.mock('~/lib/hooks/useVideoConf', () => ({
	useVideoConf: () => ({ startCall: mockStartCall, showInitCallActionSheet: jest.fn(), callEnabled: true })
}));

jest.mock('~/lib/methods/helpers/info', () => ({
	...jest.requireActual('~/lib/methods/helpers/info'),
	showConfirmationAlert: jest.fn()
}));

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	...jest.requireActual('~/lib/methods/helpers/deviceInfo'),
	isIOS: true,
	isAndroid: false
}));

jest.mock('react-native-incall-manager', () => ({
	start: jest.fn(),
	stop: jest.fn(),
	setForceSpeakerphoneOn: jest.fn(() => Promise.resolve())
}));

jest.mock('~/lib/hooks/useResponsiveLayout/useResponsiveLayout', () => ({
	useResponsiveLayout: jest.fn(() => ({ width: 375, height: 812 }))
}));

const VOICE_UUID = 'a1b2c3d4-0000-4000-8000-000000000001';

type TSub = { event: string; handler: (data: { callUUID: string }) => void; removed: boolean; remove: jest.Mock };
let subs: TSub[] = [];
const fireNativeEndCall = (callUUID: string) => {
	subs.filter(s => s.event === 'endCall' && !s.removed).forEach(s => s.handler({ callUUID }));
};

const Wrapper = ({ children }: { children: ReactNode }) => <Provider store={mockedStore}>{children}</Provider>;

const flush = async () => {
	await act(async () => {
		for (let i = 0; i < 50; i++) {
			// eslint-disable-next-line no-await-in-loop
			await Promise.resolve();
		}
	});
};

describe('CallButtons — Start video call waits for CallKit to end the voice call', () => {
	beforeEach(() => {
		mockStartCall.mockReset();
		jest.mocked(showConfirmationAlert).mockReset();
		jest.mocked(showActionSheetRef).mockReset();
		subs = [];
		jest.mocked(RNCallKeep.addEventListener).mockReset();
		jest.mocked(RNCallKeep.addEventListener).mockImplementation(((event: string, handler: TSub['handler']) => {
			const sub: TSub = { event, handler, removed: false, remove: jest.fn() };
			sub.remove.mockImplementation(() => {
				sub.removed = true;
			});
			subs.push(sub);
			return sub;
		}) as any);
		jest
			.mocked(RNCallKeep.getCalls as unknown as jest.Mock)
			.mockResolvedValue([{ callUUID: VOICE_UUID.toUpperCase(), hasEnded: false }]);

		useCallStore.getState().reset();
		useCallStore.setState({
			call: { state: 'active', muted: false, held: false, contact: {}, emitter: { on: jest.fn(), off: jest.fn() } } as any,
			callId: VOICE_UUID,
			callState: 'active',
			roomId: 'room-1',
			escalated: false,
			features: ['direct-message'] as any,
			endCall: jest.fn()
		});
	});

	it('AC2: after confirming, startVideoCall runs only after the native end event, exactly once, and endCall runs once', async () => {
		const { getByTestId } = render(<CallButtons />, { wrapper: Wrapper });
		fireEvent.press(getByTestId('call-view-more'));
		const { options } = jest.mocked(showActionSheetRef).mock.calls[0][0] as {
			options: { testID: string; onPress: () => void }[];
		};
		const videoOption = options.find(option => option.testID === 'call-view-more-video');
		expect(videoOption).toBeDefined();
		act(() => videoOption!.onPress());

		const { onPress: confirm } = jest.mocked(showConfirmationAlert).mock.calls[0][0] as { onPress: () => void };
		const endCall = useCallStore.getState().endCall as jest.Mock;

		act(() => confirm());
		await flush();

		expect(mockStartCall).not.toHaveBeenCalled();
		expect(endCall).toHaveBeenCalledTimes(1);

		act(() => fireNativeEndCall(VOICE_UUID.toUpperCase()));
		await flush();

		expect(mockStartCall).toHaveBeenCalledTimes(1);
		expect(endCall).toHaveBeenCalledTimes(1);
		expect(endCall.mock.invocationCallOrder[0]).toBeLessThan(mockStartCall.mock.invocationCallOrder[0]);
	});

	const openConfirm = () => {
		const { getByTestId } = render(<CallButtons />, { wrapper: Wrapper });
		fireEvent.press(getByTestId('call-view-more'));
		const { options } = jest.mocked(showActionSheetRef).mock.calls[0][0] as {
			options: { testID: string; onPress: () => void }[];
		};
		act(() => options.find(o => o.testID === 'call-view-more-video')!.onPress());
		return jest.mocked(showConfirmationAlert).mock.calls[0][0] as { onPress: () => void };
	};

	it('two confirm presses: startVideoCall never before the native end, then once per press', async () => {
		const { onPress } = openConfirm();
		act(() => onPress());
		act(() => onPress());
		await flush();
		expect(mockStartCall).not.toHaveBeenCalled();
		fireNativeEndCall(VOICE_UUID);
		await flush();
		expect(mockStartCall).toHaveBeenCalledTimes(2);
	});

	it('an unrelated uuid event does not release startVideoCall', async () => {
		const { onPress } = openConfirm();
		act(() => onPress());
		await flush();
		fireNativeEndCall('ffffffff-0000-4000-8000-000000000002');
		await flush();
		expect(mockStartCall).not.toHaveBeenCalled();
		fireNativeEndCall(VOICE_UUID);
		await flush();
		expect(mockStartCall).toHaveBeenCalledTimes(1);
	});
});
