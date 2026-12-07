import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { activateKeepAwake } from 'expo-keep-awake';
import { useNavigation } from '@react-navigation/native';

import AudioPlayer from '..';
import Seek from '../Seek';
import AudioManager from '~/lib/methods/AudioManager';

jest.mock('~/lib/methods/AudioManager', () => ({
	__esModule: true,
	default: {
		loadAudio: jest.fn(),
		setOnPlaybackStatusUpdate: jest.fn(),
		setRate: jest.fn(),
		addAudioRendered: jest.fn(),
		removeAudioRendered: jest.fn(),
		pauseAudio: jest.fn(),
		playAudio: jest.fn(),
		setPositionAsync: jest.fn(() => Promise.resolve())
	}
}));

jest.mock('~/lib/methods/userPreferences', () => ({
	useUserPreferences: () => [1.0]
}));

jest.mock('expo-keep-awake', () => ({
	activateKeepAwake: jest.fn(),
	deactivateKeepAwake: jest.fn()
}));

jest.mock('~/theme', () => ({
	useTheme: () => ({ theme: 'light', colors: { surfaceTint: '#ffffff', strokeExtraLight: '#eeeeee' } })
}));

let capturedFocusCb: (() => void) | undefined;
let mockUnsubscribe: jest.Mock;

const seekProp = (name: 'currentTime' | 'duration'): { value: number } => screen.UNSAFE_getByType(Seek).props[name];

const flushDeferredLoad = () => act(() => new Promise(resolve => setImmediate(resolve)));

const defaultProps = {
	fileUri: 'file:///audio.mp3',
	downloadState: 'downloaded' as const,
	rid: 'room-1',
	msgId: 'msg-1'
};

describe('AudioPlayer', () => {
	beforeEach(() => {
		jest.clearAllMocks();

		(AudioManager.loadAudio as jest.Mock).mockResolvedValue('mock-audio-key');
		(AudioManager.playAudio as jest.Mock).mockResolvedValue(undefined);
		(AudioManager.pauseAudio as jest.Mock).mockResolvedValue(undefined);

		capturedFocusCb = undefined;
		mockUnsubscribe = jest.fn();
		const mockAddListener = jest.fn((event: string, cb: () => void) => {
			if (event === 'focus') capturedFocusCb = cb;
			return mockUnsubscribe;
		});
		(useNavigation as jest.Mock).mockReturnValue({ navigate: jest.fn(), addListener: mockAddListener });
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	describe('audio loading', () => {
		it('calls AudioManager.loadAudio with correct params when fileUri is set and downloadState is downloaded', async () => {
			render(<AudioPlayer {...defaultProps} />);

			await waitFor(() => {
				expect(AudioManager.loadAudio).toHaveBeenCalledWith({
					msgId: 'msg-1',
					rid: 'room-1',
					uri: 'file:///audio.mp3'
				});
			});
		});

		it('registers playback status callback and rate after audio is loaded', async () => {
			render(<AudioPlayer {...defaultProps} />);

			await waitFor(() => {
				expect(AudioManager.setOnPlaybackStatusUpdate).toHaveBeenCalledWith('mock-audio-key', expect.any(Function));
				expect(AudioManager.setRate).toHaveBeenCalledWith('mock-audio-key', 1.0);
			});
		});

		it('does not load audio when downloadState is not downloaded', async () => {
			render(<AudioPlayer {...defaultProps} downloadState='loading' />);

			await flushDeferredLoad();

			expect(AudioManager.loadAudio).not.toHaveBeenCalled();
		});

		it('does not load audio when fileUri is empty', async () => {
			render(<AudioPlayer {...defaultProps} fileUri='' />);

			await flushDeferredLoad();

			expect(AudioManager.loadAudio).not.toHaveBeenCalled();
		});

		it('re-runs loadAudio when fileUri transitions from empty to populated', async () => {
			const { rerender } = render(<AudioPlayer {...defaultProps} fileUri='' downloadState='downloaded' />);

			expect(AudioManager.loadAudio).not.toHaveBeenCalled();

			rerender(<AudioPlayer {...defaultProps} />);

			await waitFor(() => {
				expect(AudioManager.loadAudio).toHaveBeenCalledWith({
					msgId: 'msg-1',
					rid: 'room-1',
					uri: 'file:///audio.mp3'
				});
			});
		});
	});

	describe('error handling (try-catch)', () => {
		it('skips setOnPlaybackStatusUpdate and setRate (with loaded key) when loadAudio throws', async () => {
			(AudioManager.loadAudio as jest.Mock).mockRejectedValue(new Error('load failed'));

			render(<AudioPlayer {...defaultProps} />);

			await act(async () => {});

			expect(AudioManager.setOnPlaybackStatusUpdate).not.toHaveBeenCalled();
			expect(AudioManager.setRate).not.toHaveBeenCalledWith('mock-audio-key', expect.any(Number));
		});
	});

	describe('deferred audio load cleanup', () => {
		it('skips loading the audio when the component unmounts before the load runs', async () => {
			const { unmount } = render(<AudioPlayer {...defaultProps} />);

			unmount();
			await flushDeferredLoad();

			expect(AudioManager.loadAudio).not.toHaveBeenCalled();
		});

		it('loads only the latest file when the file changes before the load runs', async () => {
			const { rerender } = render(<AudioPlayer {...defaultProps} />);

			rerender(<AudioPlayer {...defaultProps} fileUri='file:///audio2.mp3' />);
			await flushDeferredLoad();

			expect(AudioManager.loadAudio).toHaveBeenCalledTimes(1);
			expect(AudioManager.loadAudio).toHaveBeenCalledWith(expect.objectContaining({ uri: 'file:///audio2.mp3' }));
		});
	});

	describe('onPress handler', () => {
		it('always calls onPlayButtonPress callback regardless of downloadState', () => {
			const onPlayButtonPress = jest.fn();
			const { getByTestId } = render(
				<AudioPlayer {...defaultProps} downloadState='loading' onPlayButtonPress={onPlayButtonPress} />
			);

			fireEvent.press(getByTestId('play-button'));

			expect(onPlayButtonPress).toHaveBeenCalledTimes(1);
		});

		it('does not call AudioManager when downloadState is loading', () => {
			const { getByTestId } = render(<AudioPlayer {...defaultProps} downloadState='loading' />);

			fireEvent.press(getByTestId('play-button'));

			expect(AudioManager.playAudio).not.toHaveBeenCalled();
			expect(AudioManager.pauseAudio).not.toHaveBeenCalled();
		});
	});

	describe('togglePlayPause', () => {
		it('calls AudioManager.playAudio with loaded key when initially paused', async () => {
			const { getByTestId } = render(<AudioPlayer {...defaultProps} />);

			await waitFor(() => expect(AudioManager.loadAudio).toHaveBeenCalled());

			fireEvent.press(getByTestId('play-button'));

			await waitFor(() => expect(AudioManager.playAudio).toHaveBeenCalledWith('mock-audio-key'));
		});

		it('calls AudioManager.pauseAudio when audio is currently playing', async () => {
			const { getByTestId } = render(<AudioPlayer {...defaultProps} />);

			await waitFor(() => expect(AudioManager.setOnPlaybackStatusUpdate).toHaveBeenCalled());
			const statusCb = (AudioManager.setOnPlaybackStatusUpdate as jest.Mock).mock.calls[0][1] as Function;

			act(() => statusCb({ isLoaded: true, playing: true }));

			fireEvent.press(getByTestId('play-button'));

			await waitFor(() => expect(AudioManager.pauseAudio).toHaveBeenCalled());
		});
	});

	describe('UI feedback: play/pause button label and timing', () => {
		it('play button shows Pause label while audio is playing', async () => {
			const { getByTestId } = render(<AudioPlayer {...defaultProps} />);

			await waitFor(() => expect(AudioManager.setOnPlaybackStatusUpdate).toHaveBeenCalled());
			const statusCb = (AudioManager.setOnPlaybackStatusUpdate as jest.Mock).mock.calls[0][1] as Function;

			act(() => statusCb({ isLoaded: true, playing: true }));

			await waitFor(() => expect(getByTestId('play-button').props.accessibilityLabel).toBe('Pause'));
		});

		it('play button shows Play label after audio is paused', async () => {
			const { getByTestId } = render(<AudioPlayer {...defaultProps} />);

			await waitFor(() => expect(AudioManager.setOnPlaybackStatusUpdate).toHaveBeenCalled());
			const statusCb = (AudioManager.setOnPlaybackStatusUpdate as jest.Mock).mock.calls[0][1] as Function;

			act(() => statusCb({ isLoaded: true, playing: true }));
			await waitFor(() => expect(getByTestId('play-button').props.accessibilityLabel).toBe('Pause'));

			act(() => statusCb({ isLoaded: true, playing: false }));
			await waitFor(() => expect(getByTestId('play-button').props.accessibilityLabel).toBe('Play'));
		});
	});

	describe('keep-awake effect', () => {
		it('calls activateKeepAwake when playback starts', async () => {
			render(<AudioPlayer {...defaultProps} />);

			await waitFor(() => expect(AudioManager.setOnPlaybackStatusUpdate).toHaveBeenCalled());
			const statusCb = (AudioManager.setOnPlaybackStatusUpdate as jest.Mock).mock.calls[0][1] as Function;

			act(() => statusCb({ isLoaded: true, playing: true }));

			await waitFor(() => expect(activateKeepAwake).toHaveBeenCalled());
		});
	});

	describe('navigation focus/blur listeners', () => {
		it('calls setOnPlaybackStatusUpdate and addAudioRendered when screen is focused', async () => {
			render(<AudioPlayer {...defaultProps} />);

			await waitFor(() => expect(AudioManager.loadAudio).toHaveBeenCalled());
			jest.clearAllMocks();

			act(() => capturedFocusCb!());

			expect(AudioManager.setOnPlaybackStatusUpdate).toHaveBeenCalled();
			expect(AudioManager.addAudioRendered).toHaveBeenCalled();
		});

		it('calls both unsubscribe functions on unmount', () => {
			const { unmount } = render(<AudioPlayer {...defaultProps} />);

			act(() => unmount());

			expect(mockUnsubscribe).toHaveBeenCalledTimes(2);
		});
	});

	describe('onPlaybackStatusUpdate callback chain', () => {
		it('updates duration.value and currentTime.value from the status object', async () => {
			render(<AudioPlayer {...defaultProps} />);

			await waitFor(() => expect(AudioManager.setOnPlaybackStatusUpdate).toHaveBeenCalled());
			const statusCb = (AudioManager.setOnPlaybackStatusUpdate as jest.Mock).mock.calls[0][1] as Function;

			const durationValue = seekProp('duration');
			const currentTimeValue = seekProp('currentTime');

			act(() => statusCb({ isLoaded: true, duration: 10, currentTime: 3, playing: false }));

			await waitFor(() => expect(durationValue.value).toBe(10));
			await waitFor(() => expect(currentTimeValue.value).toBe(3));
		});

		it('clamps currentTime.value to the duration', async () => {
			render(<AudioPlayer {...defaultProps} />);

			await waitFor(() => expect(AudioManager.setOnPlaybackStatusUpdate).toHaveBeenCalled());
			const statusCb = (AudioManager.setOnPlaybackStatusUpdate as jest.Mock).mock.calls[0][1] as Function;

			const currentTimeValue = seekProp('currentTime');

			act(() => statusCb({ isLoaded: true, duration: 5, currentTime: 2, playing: false }));
			await waitFor(() => expect(currentTimeValue.value).toBe(2));

			act(() => statusCb({ isLoaded: true, duration: 5, currentTime: 9, playing: false }));
			await waitFor(() => expect(currentTimeValue.value).toBe(5));
		});

		it('does not update shared values when duration is absent', async () => {
			render(<AudioPlayer {...defaultProps} />);

			await waitFor(() => expect(AudioManager.setOnPlaybackStatusUpdate).toHaveBeenCalled());
			const statusCb = (AudioManager.setOnPlaybackStatusUpdate as jest.Mock).mock.calls[0][1] as Function;

			const durationValue = seekProp('duration');

			act(() => statusCb({ isLoaded: true, playing: false }));

			await waitFor(() => expect(durationValue.value).toBe(0));
		});

		it('resets paused to true and currentTime to 0 when audio finishes (didJustFinish)', async () => {
			const { getByTestId } = render(<AudioPlayer {...defaultProps} />);

			await waitFor(() => expect(AudioManager.setOnPlaybackStatusUpdate).toHaveBeenCalled());
			const statusCb = (AudioManager.setOnPlaybackStatusUpdate as jest.Mock).mock.calls[0][1] as Function;

			const currentTimeValue = seekProp('currentTime');

			act(() => statusCb({ isLoaded: true, playing: true, duration: 5, currentTime: 4 }));

			act(() => statusCb({ isLoaded: true, playing: false, didJustFinish: true, currentTime: 5, duration: 5 }));

			await waitFor(() => {
				expect(getByTestId('play-button').props.accessibilityLabel).toBe('Play');
				expect(currentTimeValue.value).toBe(0);
			});
		});
	});
});
