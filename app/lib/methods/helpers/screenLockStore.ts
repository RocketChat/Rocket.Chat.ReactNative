import { create } from 'zustand';

interface IScreenLockStore {
	runningLockChecks: number;
	openUnlockPrompts: number;
}

export const useScreenLockStore = create<IScreenLockStore>(() => ({
	runningLockChecks: 0,
	openUnlockPrompts: 0
}));

const countWhileRunning = async <T>(counter: keyof IScreenLockStore, operation: () => Promise<T>): Promise<T> => {
	useScreenLockStore.setState(state => ({ [counter]: state[counter] + 1 }));
	try {
		return await operation();
	} finally {
		useScreenLockStore.setState(state => ({ [counter]: state[counter] - 1 }));
	}
};

export const trackLockCheck = <T>(lockCheck: () => Promise<T>): Promise<T> => countWhileRunning('runningLockChecks', lockCheck);

export const trackUnlockPrompt = <T>(unlockPrompt: () => Promise<T>): Promise<T> =>
	countWhileRunning('openUnlockPrompts', unlockPrompt);

export const isLockCheckRunning = (): boolean => useScreenLockStore.getState().runningLockChecks > 0;

export const isUnlockPromptOpen = (): boolean => useScreenLockStore.getState().openUnlockPrompts > 0;
