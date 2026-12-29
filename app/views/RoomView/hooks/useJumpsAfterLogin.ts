import { useEffect, useRef } from 'react';

import { getMessageById } from '~/lib/database/services/Message';
import sdk from '~/lib/services/sdk';
import { type IRoomViewProps } from '../definitions';

const isStoredInMainRoom = async (messageId: string): Promise<boolean> => {
	const message = await getMessageById(messageId);
	return !!message && !message.tmid;
};

interface IUseJumpsAfterLoginResult {
	jumpAfterLogin: (jump: () => void, messageId?: string) => Promise<void>;
	cancelWaitingJumps: () => void;
}

export function useJumpsAfterLogin(
	navigation: IRoomViewProps['navigation'],
	isAuthenticated: boolean
): IUseJumpsAfterLoginResult {
	const waitingJumpsRef = useRef<(() => void)[]>([]);

	const cancelWaitingJumps = () => {
		waitingJumpsRef.current = [];
	};

	const jumpAfterLogin = async (jump: () => void, messageId?: string) => {
		if (sdk.currentLogin) {
			jump();
			return;
		}
		waitingJumpsRef.current.push(jump);
		const canJumpNow = !!messageId && (await isStoredInMainRoom(messageId));
		if (canJumpNow && waitingJumpsRef.current.includes(jump)) {
			waitingJumpsRef.current = waitingJumpsRef.current.filter(waitingJump => waitingJump !== jump);
			jump();
		}
	};

	useEffect(() => {
		if (!isAuthenticated) {
			return;
		}
		const jumps = waitingJumpsRef.current;
		waitingJumpsRef.current = [];
		if (jumps.length && navigation.isFocused()) {
			jumps.forEach(jump => jump());
		}
	}, [isAuthenticated, navigation]);

	return { jumpAfterLogin, cancelWaitingJumps };
}
