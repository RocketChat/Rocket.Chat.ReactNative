import { renderHook } from '@testing-library/react-native';

import AudioManager from '~/lib/methods/AudioManager';
import { useRoomAudioLifecycle } from '../useRoomAudioLifecycle';

const mockReleaseRoomAudios = jest.fn();
jest.mock('~/lib/methods/AudioManager', () => ({
	pauseAudio: jest.fn(),
	retainRoomAudios: jest.fn(() => mockReleaseRoomAudios)
}));

const mockUnsubscribeBlur = jest.fn();
const mockNavigation = { addListener: jest.fn((_event: string, _handler: () => void) => mockUnsubscribeBlur) };
jest.mock('@react-navigation/native', () => ({
	useNavigation: () => mockNavigation
}));

const mockRetainRoomAudios = AudioManager.retainRoomAudios as jest.Mock;
const mockPauseAudio = AudioManager.pauseAudio as jest.Mock;

describe('useRoomAudioLifecycle', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('pauses audio on blur', () => {
		renderHook(() => useRoomAudioLifecycle('rid-1'));

		expect(mockNavigation.addListener).toHaveBeenCalledWith('blur', expect.any(Function));
		const [, blurHandler] = mockNavigation.addListener.mock.calls[0];
		blurHandler();

		expect(mockPauseAudio).toHaveBeenCalledTimes(1);
	});

	it("holds the room's audio while mounted and lets it go on unmount", () => {
		const { unmount } = renderHook(() => useRoomAudioLifecycle('rid-1'));

		expect(mockRetainRoomAudios).toHaveBeenCalledWith('rid-1');
		expect(mockReleaseRoomAudios).not.toHaveBeenCalled();

		unmount();

		expect(mockUnsubscribeBlur).toHaveBeenCalledTimes(1);
		expect(mockReleaseRoomAudios).toHaveBeenCalledTimes(1);
	});

	it('holds no audio without a room', () => {
		const { unmount } = renderHook(() => useRoomAudioLifecycle(undefined));

		unmount();

		expect(mockRetainRoomAudios).not.toHaveBeenCalled();
	});
});
