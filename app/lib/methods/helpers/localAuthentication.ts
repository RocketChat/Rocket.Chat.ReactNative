import * as LocalAuthentication from 'expo-local-authentication';
import RNBootSplash from 'react-native-bootsplash';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sha256 } from 'js-sha256';

import dayjs from '~/lib/dayjs';
import UserPreferences from '../userPreferences';
import database from '~/lib/database';
import { getServerById } from '~/lib/database/services/Server';
import { getServerTimeSync } from '~/lib/services/getServerTimeSync';
import { biometricTrustStore } from '~/lib/biometricTrustStore';
import {
	ATTEMPTS_KEY,
	CHANGE_PASSCODE_EMITTER,
	E2E_TESTS_AUTO_LOCK_TIME,
	LOCAL_AUTHENTICATE_EMITTER,
	LOCKED_OUT_TIMER_KEY,
	PASSCODE_KEY
} from '~/lib/constants/localAuthentication';
import I18n from '~/i18n';
import {
	type BiometricInvalidationReason,
	type BiometricPromptCopy,
	type BiometricTrustState,
	type TrustResult
} from '~/definitions/IBiometricTrustStore';
import { type TServerModel } from '~/definitions/IServer';
import log from './log';
import EventEmitter from './events';
import { isIOS } from './deviceInfo';
import { canSaveSession, finishLockCheck, markUnlockPromptOpen, startLockCheck } from './screenLockStore';

export const saveLastLocalAuthenticationSession = async (
	server: string,
	serverRecord?: TServerModel,
	timesync?: number | null
): Promise<void> => {
	if (!timesync) {
		timesync = new Date().getTime();
	}

	const serversDB = database.servers;
	const serversCollection = serversDB.get('servers');
	await serversDB.write(async () => {
		try {
			if (!serverRecord) {
				serverRecord = await serversCollection.find(server);
			}
			const time = timesync || 0;
			await serverRecord.update(record => {
				record.lastLocalAuthenticatedSession = new Date(time);
			});
		} catch (e) {
			// Do nothing
		}
	});
};

export const resetAttempts = (): Promise<void> => AsyncStorage.multiRemove([LOCKED_OUT_TIMER_KEY, ATTEMPTS_KEY]);

// Lets catch blocks tell a benign cancel/supersede apart from a real failure.
export class UserCanceledError extends Error {
	constructor() {
		super('User canceled local authentication');
		this.name = 'UserCanceledError';
	}
}

// A dismissed unlock modal is benign; a real failure must not be swallowed as a cancel.
export const logUnlessUserCanceled = (e: unknown): void => {
	if (!(e instanceof UserCanceledError)) {
		log(e);
	}
};

interface IUnlockPrompt {
	hasBiometry: boolean;
	canClose?: boolean;
	reason?: BiometricInvalidationReason;
	onPromptOpen?: () => void;
	onPasscodeAccepted?: (enteredAt: number) => void;
}

const openModal = ({ hasBiometry, canClose, reason, onPromptOpen, onPasscodeAccepted }: IUnlockPrompt) =>
	new Promise<void>((resolve, reject) => {
		onPromptOpen?.();
		EventEmitter.emit(LOCAL_AUTHENTICATE_EMITTER, {
			submit: () => resolve(),
			onPasscodeAccepted,
			hasBiometry,
			canClose,
			reason,
			cancel: () => reject(new UserCanceledError())
		});
	});

const authenticate = async (unlockPrompt: IUnlockPrompt) => {
	let clearingAttempts: Promise<void> | undefined;
	const onPasscodeAccepted = (enteredAt: number) => {
		clearingAttempts = resetAttempts();
		unlockPrompt.onPasscodeAccepted?.(enteredAt);
	};

	await openModal({ ...unlockPrompt, onPasscodeAccepted });
	await clearingAttempts;
};

const openChangePasscodeModal = ({ force }: { force: boolean }) =>
	new Promise<string>((resolve, reject) => {
		EventEmitter.emit(CHANGE_PASSCODE_EMITTER, {
			submit: (passcode: string) => resolve(passcode),
			cancel: () => reject(new UserCanceledError()),
			force
		});
	});

export const changePasscode = async ({ force = false }: { force: boolean }): Promise<void> => {
	const passcode = await openChangePasscodeModal({ force });
	UserPreferences.setString(PASSCODE_KEY, sha256(passcode));
};

const buildPromptCopy = (force?: boolean): BiometricPromptCopy => ({
	title: I18n.t('Local_authentication_biometry_title'),
	cancel: force ? I18n.t('Dont_activate') : I18n.t('Local_authentication_biometry_fallback')
});

const classifyPresenceError = (error?: LocalAuthentication.LocalAuthenticationError): TrustResult => {
	switch (error) {
		case 'user_cancel':
		case 'app_cancel':
		case 'system_cancel':
		case 'user_fallback':
		// Deliberate: a non-match ends the prompt with nothing proven, same as a cancel. The toggle
		// flipping back is the feedback; an alert here would fire on every mistimed finger.
		case 'authentication_failed':
			return { kind: 'canceled' };
		case 'not_enrolled':
			return { kind: 'unavailable' };
		// 'not_available' deliberately falls through to the non-destructive default, as 'lockout' does:
		// expo maps the transient ERROR_HW_UNAVAILABLE onto it alongside ERROR_NO_BIOMETRICS, and
		// `unavailable` tears the enrollment down for good.
		default:
			return { kind: 'error', cause: error };
	}
};

// Single source for the sentinel-then-key-check order.
type EnrollmentCheck = { state: 'valid' | 'absent' | 'invalid' } | { state: 'error'; cause: unknown };

const checkBiometricEnrollment = async (): Promise<EnrollmentCheck> => {
	try {
		if (!(await biometricTrustStore.hasEnrollment())) {
			return { state: 'absent' };
		}
		return { state: (await biometricTrustStore.isEnrollmentValid()) ? 'valid' : 'invalid' };
	} catch (cause) {
		return { state: 'error', cause };
	}
};

// Proves presence, not just an unchanged enrollment: on iOS the sentinel read is the prompt, on Android it is not.
export const biometryAuth = async (force?: boolean): Promise<TrustResult> => {
	const promptCopy = buildPromptCopy(force);

	if (isIOS) {
		return biometricTrustStore.verify({ promptCopy });
	}

	const enrollment = await checkBiometricEnrollment();
	if (enrollment.state === 'absent') {
		return { kind: 'unavailable' };
	}
	if (enrollment.state === 'invalid') {
		return { kind: 'enrollmentChanged' };
	}
	if (enrollment.state === 'error') {
		return { kind: 'error', cause: enrollment.cause };
	}

	try {
		const presence = await LocalAuthentication.authenticateAsync({
			disableDeviceFallback: true,
			// Class 3 only; expo defaults to 'weak'.
			biometricsSecurityLevel: 'strong',
			cancelLabel: promptCopy.cancel,
			promptMessage: promptCopy.title
		});
		return presence.success ? { kind: 'success' } : classifyPresenceError(presence.error);
	} catch (e) {
		return { kind: 'error', cause: e };
	}
};

// Class 3 (strong) biometrics only; a weak enroll cannot back the sentinel.
export const hasSupportedBiometry = async (): Promise<boolean> => {
	try {
		if (!(await LocalAuthentication.isEnrolledAsync())) {
			return false;
		}
		const level = await LocalAuthentication.getEnrolledLevelAsync();
		return level === LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG;
	} catch {
		return false;
	}
};

/*
 * Binds the trust sentinel and captures the user's consent for biometric unlock. Every enable path
 * (first passcode, settings toggle) must go through here: the sentinel write is silent, so it can't
 * double as consent.
 */
export const enableBiometry = async (): Promise<TrustResult> => {
	// Without a strong biometric enroll() can only produce a downgraded sentinel, so don't offer the
	// opt-in at all rather than offering and revoking it.
	if (!(await hasSupportedBiometry())) {
		biometricTrustStore.setEnabled(false);
		return { kind: 'unavailable' };
	}

	const enrollResult = await biometricTrustStore.enroll();
	if (enrollResult.kind !== 'success') {
		// disenroll() first: the reverse order can orphan a sentinel a partial enroll left behind.
		await biometricTrustStore.disenroll();
		biometricTrustStore.setEnabled(false);
		return enrollResult;
	}

	// Via biometryAuth, not verify(): a prompt that never appeared isn't consent.
	const consent = await biometryAuth(true);
	if (consent.kind !== 'success') {
		await biometricTrustStore.disenroll();
		biometricTrustStore.setEnabled(false);
		return consent;
	}

	biometricTrustStore.setEnabled(true);
	return { kind: 'success' };
};

export const checkHasPasscode = async ({ force = true }: { force?: boolean }): Promise<{ newPasscode?: boolean } | void> => {
	const storedPasscode = UserPreferences.getString(PASSCODE_KEY);
	if (!storedPasscode) {
		await changePasscode({ force });
		await enableBiometry();
		return Promise.resolve({ newPasscode: true });
	}
	return Promise.resolve();
};

const hideSplashScreen = async () => {
	try {
		await RNBootSplash.hide({ fade: true });
	} catch {
		// Do nothing
	}
};

/*
 * Non-prompting. Lets an enrollment change force the passcode even inside the auto-lock window.
 * `checkFailed` is a separate state on purpose: a trust check that could not complete must fail
 * closed without failing destructive.
 */
export type TRelockReason = 'none' | 'checkFailed' | BiometricInvalidationReason;

const hasPendingRelock = (trust: BiometricTrustState): boolean =>
	trust === 'enabledRelockPending' || trust === 'disabledRelockPending';

const getRelockReason = async (): Promise<TRelockReason> => {
	switch (biometricTrustStore.readTrustState()) {
		case 'disabled':
			return 'none';
		case 'disabledRelockPending':
			return 'trustLost';
		case 'enabled':
		case 'enabledRelockPending': {
			const enrollment = await checkBiometricEnrollment();
			if (enrollment.state === 'error') {
				log(enrollment.cause);
				return 'checkFailed';
			}
			if (enrollment.state === 'invalid') {
				return 'enrollmentChanged';
			}
			if (enrollment.state === 'absent') {
				return 'trustLost';
			}
			return hasPendingRelock(biometricTrustStore.readTrustState()) ? 'relockRequired' : 'none';
		}
	}
};

interface IHandleLocalAuthentication {
	canCloseModal?: boolean;
	// Result of a check the caller already ran; omit it to compute here. `'none'` skips the recheck.
	relockReason?: TRelockReason;
	onPromptOpen?: () => void;
	onPasscodeAccepted?: (enteredAt: number) => void;
}

export const handleLocalAuthentication = async ({
	canCloseModal: canClose = false,
	relockReason,
	onPromptOpen,
	onPasscodeAccepted
}: IHandleLocalAuthentication = {}) => {
	const biometryEnabled = biometricTrustStore.isEnabled();

	const reason = relockReason ?? (await getRelockReason());
	if (reason !== 'none' && reason !== 'checkFailed') {
		if (biometryEnabled) {
			await biometricTrustStore.invalidate();
		}
		await authenticate({ hasBiometry: false, canClose, reason, onPromptOpen, onPasscodeAccepted });
		biometricTrustStore.setRelockPending(false);
		return;
	}

	/*
	 * The check itself failed — a busy sensor, a one-off keychain error, a broken bridge. Demand the
	 * passcode and hide a biometry button we can't vouch for, but leave the enrollment intact: the
	 * teardown is irreversible and the user would have to re-opt-in with no idea why. The relock
	 * marker is deliberately left as it is, so a persistent failure keeps forcing the passcode.
	 */
	if (reason === 'checkFailed') {
		await authenticate({ hasBiometry: false, canClose, onPromptOpen, onPasscodeAccepted });
		return;
	}

	const hasBiometry = biometryEnabled && (await hasSupportedBiometry());

	// Modal first so it covers the app; PasscodeEnter prompts biometry from behind it.
	await authenticate({ hasBiometry, canClose, onPromptOpen, onPasscodeAccepted });
	biometricTrustStore.setRelockPending(false);
};

const needsUnlock = (
	{ autoLockTime: configuredAutoLockTime, lastLocalAuthenticatedSession }: TServerModel,
	timesync: number | null,
	relockReason: TRelockReason
): boolean => {
	const autoLockTime = process.env.RUNNING_E2E_TESTS === 'true' ? E2E_TESTS_AUTO_LOCK_TIME : configuredAutoLockTime;
	const secondsSinceLastSession = dayjs(timesync).diff(lastLocalAuthenticatedSession, 'seconds');
	const isSessionExpired = !!autoLockTime && secondsSinceLastSession >= autoLockTime;

	return !timesync || relockReason !== 'none' || isSessionExpired;
};

const MAX_SESSION_CORRECTION_DELAY = 3000;

const correctSessionToServerTime = async (serverRecord: TServerModel, enteredAt: number): Promise<void> => {
	const timesync = await getServerTimeSync(serverRecord.id);
	const elapsedSinceEntered = Date.now() - enteredAt;
	const isAnsweredInTime = elapsedSinceEntered >= 0 && elapsedSinceEntered <= MAX_SESSION_CORRECTION_DELAY;
	if (timesync && isAnsweredInTime) {
		await saveLastLocalAuthenticationSession(serverRecord.id, serverRecord, timesync - elapsedSinceEntered);
	}
};

interface IAskForPasscode {
	serverRecord: TServerModel;
	lockCheck: symbol;
	relockReason: TRelockReason;
	serverClockOffset: number;
}

const askForPasscode = async ({ serverRecord, lockCheck, relockReason, serverClockOffset }: IAskForPasscode): Promise<void> => {
	let savingSession: Promise<void> | undefined;
	const onPromptOpen = () => markUnlockPromptOpen(lockCheck);
	const onPasscodeAccepted = (enteredAt: number) => {
		finishLockCheck(lockCheck);
		savingSession = saveLastLocalAuthenticationSession(serverRecord.id, serverRecord, enteredAt + serverClockOffset);
		correctSessionToServerTime(serverRecord, enteredAt).catch(log);
	};

	await handleLocalAuthentication({ relockReason, onPromptOpen, onPasscodeAccepted });
	await savingSession;
};

const unlockIfNeeded = async (serverRecord: TServerModel, lockCheck: symbol): Promise<void> => {
	const timesync = await getServerTimeSync(serverRecord.id);
	const serverClockOffset = timesync ? timesync - Date.now() : 0;
	const passcodeCheck = await checkHasPasscode({});

	if (passcodeCheck?.newPasscode) {
		await resetAttempts();
	} else {
		const relockReason = await getRelockReason();
		if (needsUnlock(serverRecord, timesync, relockReason)) {
			await hideSplashScreen();
			await askForPasscode({ serverRecord, lockCheck, relockReason, serverClockOffset });
			return;
		}
	}

	if (canSaveSession(lockCheck)) {
		await saveLastLocalAuthenticationSession(serverRecord.id, serverRecord, timesync);
	}
};

export const localAuthenticate = async (server: string): Promise<void> => {
	const lockCheck = startLockCheck();
	try {
		const serverRecord = await getServerById(server);
		if (!serverRecord) {
			throw new Error('Server record not found');
		}
		if (serverRecord.autoLock) {
			await unlockIfNeeded(serverRecord, lockCheck);
		}
	} finally {
		finishLockCheck(lockCheck);
	}
};

export const supportedBiometryLabel = async (): Promise<string | null> => {
	try {
		const enrolled = await hasSupportedBiometry();

		if (!enrolled) {
			return null;
		}

		const supported = await LocalAuthentication.supportedAuthenticationTypesAsync();

		if (supported.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
			return isIOS ? 'FaceID' : I18n.t('Local_authentication_facial_recognition');
		}
		if (supported.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
			return isIOS ? 'TouchID' : I18n.t('Local_authentication_fingerprint');
		}
	} catch {
		// Do nothing
	}
	return null;
};
