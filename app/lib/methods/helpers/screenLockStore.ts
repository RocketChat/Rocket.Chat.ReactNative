import { create } from 'zustand';

interface IScreenLockStore {
	newestRunningLockCheck: symbol | null;
	openUnlockPrompt: symbol | null;
}

export const useScreenLockStore = create<IScreenLockStore>(() => ({
	newestRunningLockCheck: null,
	openUnlockPrompt: null
}));

export const startLockCheck = (): symbol => {
	const lockCheck = Symbol('lockCheck');
	useScreenLockStore.setState({ newestRunningLockCheck: lockCheck });
	return lockCheck;
};

export const markUnlockPromptOpen = (lockCheck: symbol): void => {
	useScreenLockStore.setState({ openUnlockPrompt: lockCheck });
};

export const finishLockCheck = (lockCheck: symbol): void => {
	useScreenLockStore.setState(({ newestRunningLockCheck, openUnlockPrompt }) => ({
		newestRunningLockCheck: newestRunningLockCheck === lockCheck ? null : newestRunningLockCheck,
		openUnlockPrompt: openUnlockPrompt === lockCheck ? null : openUnlockPrompt
	}));
};

export const canSaveSession = (lockCheck: symbol): boolean => {
	const { newestRunningLockCheck, openUnlockPrompt } = useScreenLockStore.getState();
	return newestRunningLockCheck === lockCheck && !openUnlockPrompt;
};

export const isScreenUnlocked = (): boolean => {
	const { newestRunningLockCheck, openUnlockPrompt } = useScreenLockStore.getState();
	return !newestRunningLockCheck && !openUnlockPrompt;
};
