import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

import { haptics, pressWithSelectionHaptic, pressWithToggleHaptic } from '../haptics';

const flushPromises = () => new Promise(resolve => setImmediate(resolve));

const setPlatform = (os: 'ios' | 'android', version: number | string) => {
	Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
	Object.defineProperty(Platform, 'Version', { configurable: true, get: () => version });
};

const originalOS = Platform.OS;
const originalVersion = Platform.Version;

describe('haptics', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	afterAll(() => {
		setPlatform(originalOS as 'ios' | 'android', originalVersion);
	});

	it('plays through the UIKit generators on iOS and leaves switches to the system', () => {
		setPlatform('ios', '26.0');

		haptics.success();
		haptics.switchToggledOnAndroid(true);

		expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
		expect(Haptics.impactAsync).not.toHaveBeenCalled();
		expect(Haptics.performAndroidHapticsAsync).not.toHaveBeenCalled();
	});

	describe('on Android', () => {
		it.each([
			['selection', () => haptics.selection(), Haptics.AndroidHaptics.Segment_Tick, Haptics.AndroidHaptics.Clock_Tick],
			['toggle on', () => haptics.toggle(true), Haptics.AndroidHaptics.Toggle_On, Haptics.AndroidHaptics.Context_Click],
			['toggle off', () => haptics.toggle(false), Haptics.AndroidHaptics.Toggle_Off, Haptics.AndroidHaptics.Context_Click],
			[
				'switch toggled',
				() => haptics.switchToggledOnAndroid(true),
				Haptics.AndroidHaptics.Toggle_On,
				Haptics.AndroidHaptics.Context_Click
			],
			['dragStart', () => haptics.dragStart(), Haptics.AndroidHaptics.Drag_Start, Haptics.AndroidHaptics.Long_Press]
		])('plays %s with an Android 14 constant and falls back before it', (_name, play, modernType, fallbackType) => {
			setPlatform('android', 34);
			play();
			setPlatform('android', 33);
			play();

			expect(Haptics.performAndroidHapticsAsync).toHaveBeenNthCalledWith(1, modernType);
			expect(Haptics.performAndroidHapticsAsync).toHaveBeenNthCalledWith(2, fallbackType);
		});

		it.each([
			['success', () => haptics.success(), Haptics.AndroidHaptics.Confirm, Haptics.AndroidHaptics.Context_Click],
			['warning', () => haptics.warning(), Haptics.AndroidHaptics.Reject, Haptics.AndroidHaptics.Long_Press],
			['error', () => haptics.error(), Haptics.AndroidHaptics.Reject, Haptics.AndroidHaptics.Long_Press]
		])('plays %s with an Android 11 constant and falls back before it', (_name, play, modernType, fallbackType) => {
			setPlatform('android', 30);
			play();
			setPlatform('android', 29);
			play();

			expect(Haptics.performAndroidHapticsAsync).toHaveBeenNthCalledWith(1, modernType);
			expect(Haptics.performAndroidHapticsAsync).toHaveBeenNthCalledWith(2, fallbackType);
		});

		it('never uses the vibrator APIs, so the system touch feedback setting applies', () => {
			setPlatform('android', 34);

			haptics.selection();
			haptics.success();
			haptics.impact('light');
			haptics.keyPress();

			expect(Haptics.impactAsync).not.toHaveBeenCalled();
			expect(Haptics.notificationAsync).not.toHaveBeenCalled();
			expect(Haptics.selectionAsync).not.toHaveBeenCalled();
		});
	});

	it('leaves the pull-to-refresh haptic to the system refresh control on iOS', () => {
		setPlatform('ios', '26.0');
		haptics.refreshTriggeredOnAndroid();
		setPlatform('android', 34);
		haptics.refreshTriggeredOnAndroid();

		expect(Haptics.impactAsync).not.toHaveBeenCalled();
		expect(Haptics.performAndroidHapticsAsync).toHaveBeenCalledTimes(1);
		expect(Haptics.performAndroidHapticsAsync).toHaveBeenCalledWith(Haptics.AndroidHaptics.Gesture_End);
	});

	it('plays the haptic for the state a pressed toggle row moves to before toggling it', () => {
		setPlatform('android', 34);
		const toggle = jest.fn();

		pressWithToggleHaptic(false, toggle)();

		expect(Haptics.performAndroidHapticsAsync).toHaveBeenCalledWith(Haptics.AndroidHaptics.Toggle_On);
		expect(toggle).toHaveBeenCalledTimes(1);
	});

	it('ticks only when a pressed choice changes the selection, and always selects', () => {
		setPlatform('android', 34);
		const select = jest.fn();

		pressWithSelectionHaptic(true, select)();
		expect(Haptics.performAndroidHapticsAsync).not.toHaveBeenCalled();

		pressWithSelectionHaptic(false, select)();
		expect(Haptics.performAndroidHapticsAsync).toHaveBeenCalledWith(Haptics.AndroidHaptics.Segment_Tick);
		expect(select).toHaveBeenCalledTimes(2);
	});

	it('swallows a rejection when haptics are unavailable', async () => {
		setPlatform('android', 34);
		jest.mocked(Haptics.performAndroidHapticsAsync).mockRejectedValueOnce(new Error('HapticTypeNotSupportedException'));
		const onUnhandledRejection = jest.fn();
		process.on('unhandledRejection', onUnhandledRejection);

		haptics.success();
		await flushPromises();

		process.off('unhandledRejection', onUnhandledRejection);
		expect(onUnhandledRejection).not.toHaveBeenCalled();
	});
});
