import { create } from 'zustand';

type TLockCheckId = symbol;

interface IScreenLockStore {
	latestLockCheck: TLockCheckId | null;
	isLatestLockCheckRunning: boolean;
	openUnlockPrompt: TLockCheckId | null;
}

export const useScreenLockStore = create<IScreenLockStore>(() => ({
	latestLockCheck: null,
	isLatestLockCheckRunning: false,
	openUnlockPrompt: null
}));

const withoutPromptOf = (lockCheck: TLockCheckId, openUnlockPrompt: TLockCheckId | null) =>
	openUnlockPrompt === lockCheck ? null : openUnlockPrompt;

export const startLockCheck = (): TLockCheckId => {
	const lockCheck = Symbol('lockCheck');
	useScreenLockStore.setState({ latestLockCheck: lockCheck, isLatestLockCheckRunning: true });
	return lockCheck;
};

export const markUnlockPromptOpen = (lockCheck: TLockCheckId): void => {
	useScreenLockStore.setState({ openUnlockPrompt: lockCheck });
};

export const markPasscodeAccepted = (lockCheck: TLockCheckId): void => {
	useScreenLockStore.setState(({ openUnlockPrompt }) => ({
		latestLockCheck: lockCheck,
		isLatestLockCheckRunning: false,
		openUnlockPrompt: withoutPromptOf(lockCheck, openUnlockPrompt)
	}));
};

export const finishLockCheck = (lockCheck: TLockCheckId): void => {
	useScreenLockStore.setState(({ latestLockCheck, isLatestLockCheckRunning, openUnlockPrompt }) => ({
		isLatestLockCheckRunning: isLatestLockCheckRunning && latestLockCheck !== lockCheck,
		openUnlockPrompt: withoutPromptOf(lockCheck, openUnlockPrompt)
	}));
};

export const isScreenUnlocked = (): boolean => {
	const { isLatestLockCheckRunning, openUnlockPrompt } = useScreenLockStore.getState();
	return !isLatestLockCheckRunning && !openUnlockPrompt;
};

export const hasUnlockedScreen = (lockCheck: TLockCheckId): boolean =>
	isScreenUnlocked() && useScreenLockStore.getState().latestLockCheck === lockCheck;
