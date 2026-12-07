import { renderHook } from '@testing-library/react-native';

import AudioManager from '~/lib/methods/AudioManager';
import { useRoomAudioLifecycle } from '../useRoomAudioLifecycle';

jest.mock('~/lib/methods/AudioManager', () => ({ pauseAudio: jest.fn(), unloadRoomAudios: jest.fn() }));

const mockUnsubscribeBlur = jest.fn();
const mockNavigation = { addListener: jest.fn((_event: string, _handler: () => void) => mockUnsubscribeBlur) };
jest.mock('@react-navigation/native', () => ({
	useNavigation: () => mockNavigation
}));

const mockUnloadRoomAudios = AudioManager.unloadRoomAudios as jest.Mock;

const renderRoomAudioLifecycle = (rid: string | undefined, tmid: string | undefined) => {
	const { unmount, rerender } = renderHook(
		({ rid: nextRid, tmid: nextTmid }: { rid: string | undefined; tmid: string | undefined }) =>
			useRoomAudioLifecycle(nextRid, nextTmid),
		{ initialProps: { rid, tmid } }
	);

	return { unmount, rerender, navigation: mockNavigation, unsubscribeBlur: mockUnsubscribeBlur };
};

describe('useRoomAudioLifecycle', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('unsubscribes the blur listener and unloads room audio on unmount when there is no tmid', () => {
		const { unmount, unsubscribeBlur } = renderRoomAudioLifecycle('rid-1', undefined);

		unmount();

		expect(unsubscribeBlur).toHaveBeenCalledTimes(1);
		expect(mockUnloadRoomAudios).toHaveBeenCalledWith('rid-1');
	});

	it('does not unload room audio on unmount when there is a tmid', () => {
		const { unmount } = renderRoomAudioLifecycle('rid-1', 'tmid-1');

		unmount();

		expect(mockUnloadRoomAudios).not.toHaveBeenCalled();
	});
});
