import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

const ANDROID_11 = 30;
const ANDROID_14 = 34;

type TAndroidFeedback = { type: Haptics.AndroidHaptics; minimumSdk: number };

type TFeedback = {
	ios?: () => Promise<void>;
	android: TAndroidFeedback[];
};

type TImpactWeight = 'light' | 'medium' | 'heavy';

const always = (type: Haptics.AndroidHaptics): TAndroidFeedback => ({ type, minimumSdk: 0 });
const since = (minimumSdk: number, type: Haptics.AndroidHaptics): TAndroidFeedback => ({ type, minimumSdk });

const pickAndroidFeedback = (candidates: TAndroidFeedback[]) =>
	candidates.find(candidate => (Platform.Version as number) >= candidate.minimumSdk)?.type;

const ignoreUnavailable = () => {};

const play = ({ ios, android }: TFeedback) => {
	if (Platform.OS === 'ios') {
		ios?.().catch(ignoreUnavailable);
		return;
	}
	const androidType = pickAndroidFeedback(android);
	if (androidType) {
		Haptics.performAndroidHapticsAsync(androidType).catch(ignoreUnavailable);
	}
};

const impactStyles: Record<TImpactWeight, Haptics.ImpactFeedbackStyle> = {
	light: Haptics.ImpactFeedbackStyle.Light,
	medium: Haptics.ImpactFeedbackStyle.Medium,
	heavy: Haptics.ImpactFeedbackStyle.Heavy
};

const impactAndroidTypes: Record<TImpactWeight, Haptics.AndroidHaptics> = {
	light: Haptics.AndroidHaptics.Context_Click,
	medium: Haptics.AndroidHaptics.Virtual_Key,
	heavy: Haptics.AndroidHaptics.Long_Press
};

const notify = (type: Haptics.NotificationFeedbackType) => () => Haptics.notificationAsync(type);
const impactIOS = (weight: TImpactWeight) => () => Haptics.impactAsync(impactStyles[weight]);

export const haptics = {
	selection: () =>
		play({
			ios: Haptics.selectionAsync,
			android: [since(ANDROID_14, Haptics.AndroidHaptics.Segment_Tick), always(Haptics.AndroidHaptics.Clock_Tick)]
		}),
	toggle: (isOn: boolean) =>
		play({
			ios: impactIOS('light'),
			android: [
				since(ANDROID_14, isOn ? Haptics.AndroidHaptics.Toggle_On : Haptics.AndroidHaptics.Toggle_Off),
				always(Haptics.AndroidHaptics.Context_Click)
			]
		}),
	success: () =>
		play({
			ios: notify(Haptics.NotificationFeedbackType.Success),
			android: [since(ANDROID_11, Haptics.AndroidHaptics.Confirm), always(Haptics.AndroidHaptics.Context_Click)]
		}),
	warning: () =>
		play({
			ios: notify(Haptics.NotificationFeedbackType.Warning),
			android: [since(ANDROID_11, Haptics.AndroidHaptics.Reject), always(Haptics.AndroidHaptics.Long_Press)]
		}),
	error: () =>
		play({
			ios: notify(Haptics.NotificationFeedbackType.Error),
			android: [since(ANDROID_11, Haptics.AndroidHaptics.Reject), always(Haptics.AndroidHaptics.Long_Press)]
		}),
	switchToggledOnAndroid: (isOn: boolean) =>
		play({
			android: [
				since(ANDROID_14, isOn ? Haptics.AndroidHaptics.Toggle_On : Haptics.AndroidHaptics.Toggle_Off),
				always(Haptics.AndroidHaptics.Context_Click)
			]
		}),
	threshold: () =>
		play({
			ios: impactIOS('light'),
			android: [since(ANDROID_14, Haptics.AndroidHaptics.Segment_Tick), always(Haptics.AndroidHaptics.Clock_Tick)]
		}),
	refreshTriggeredOnAndroid: () =>
		play({
			android: [since(ANDROID_11, Haptics.AndroidHaptics.Gesture_End), always(Haptics.AndroidHaptics.Context_Click)]
		}),
	dragStart: () =>
		play({
			ios: impactIOS('light'),
			android: [since(ANDROID_14, Haptics.AndroidHaptics.Drag_Start), always(Haptics.AndroidHaptics.Long_Press)]
		}),
	keyPress: () =>
		play({
			ios: impactIOS('medium'),
			android: [always(Haptics.AndroidHaptics.Virtual_Key)]
		}),
	impact: (weight: TImpactWeight) =>
		play({
			ios: impactIOS(weight),
			android: [always(impactAndroidTypes[weight])]
		})
};

export const pressWithToggleHaptic = (isOn: boolean, toggle: () => void) => () => {
	haptics.toggle(!isOn);
	toggle();
};

export const pressWithSelectionHaptic = (isSelected: boolean, select: () => void) => () => {
	if (!isSelected) {
		haptics.selection();
	}
	select();
};
