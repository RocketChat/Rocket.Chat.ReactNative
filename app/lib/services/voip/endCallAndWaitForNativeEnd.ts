import RNCallKeep from 'react-native-callkeep';

import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import log from '~/lib/methods/helpers/log';
import { useCallStore } from './useCallStore';

const NATIVE_END_TIMEOUT_MS = 3000;

const isKnownToCallKit = async (uuid: string): Promise<boolean> => {
	try {
		const calls = await RNCallKeep.getCalls();
		return Array.isArray(calls) && calls.some(call => call.callUUID.toLowerCase() === uuid && !call.hasEnded);
	} catch (error) {
		log(error);
		return false;
	}
};

const waitForNativeEnd = (uuid: string): Promise<void> =>
	new Promise(resolve => {
		const finish = () => {
			clearTimeout(timer);
			subscription.remove();
			resolve();
		};
		const subscription = RNCallKeep.addEventListener('endCall', ({ callUUID }) => {
			if (callUUID.toLowerCase() === uuid) {
				finish();
			}
		});
		const timer = setTimeout(finish, NATIVE_END_TIMEOUT_MS);
	});

export async function endCallAndWaitForNativeEnd(): Promise<void> {
	const { callId, nativeAcceptedCallId } = useCallStore.getState();
	const uuid = (callId ?? nativeAcceptedCallId)?.toLowerCase();

	if (!isIOS || !uuid || !(await isKnownToCallKit(uuid))) {
		useCallStore.getState().endCall();
		return;
	}

	const nativeEnded = waitForNativeEnd(uuid);
	useCallStore.getState().endCall();
	await nativeEnded;
}
