import mitt from 'mitt';

import { type TMarkdownStyle } from '~/containers/MessageComposer/interfaces';
import { type ILoadingEvent } from '~/containers/Loading';
import { type INotifierNotification } from '~/containers/InAppNotification';
import { type IEmitUserInteraction } from '~/containers/UIKit/interfaces';
import { type BiometricInvalidationReason } from '~/definitions/IBiometricTrustStore';
import { type ILoginCredentials } from '~/definitions/ILoginCredentials';

type TDynamicMediaDownloadEvents = {
	[key: `downloadMedia${string}`]: string;
};

type TUIKitViewEvent = `uikitView${string}`;

type TUIKitViewEvents = {
	[key: TUIKitViewEvent]: IEmitUserInteraction;
};

export type TTwoFactorMethod = 'totp' | 'email' | 'password';

export interface ITwoFactorRequest {
	method: TTwoFactorMethod;
	invalid: boolean;
	params?: ILoginCredentials;
	submit: (code: string) => void;
	cancel: () => void;
}

export interface ILocalAuthenticationRequest {
	submit: () => void;
	cancel: () => void;
	hasBiometry: boolean;
	canClose?: boolean;
	reason?: BiometricInvalidationReason;
}

export interface IChangePasscodeRequest {
	submit: (passcode: string) => void;
	cancel: () => void;
	force: boolean;
}

export type TEmitterEvents = TDynamicMediaDownloadEvents &
	TUIKitViewEvents & {
		toolbarMention: undefined;
		addMarkdown: {
			style: TMarkdownStyle;
		};
		setKeyboardHeight: number;
		setKeyboardHeightThread: number;
		setComposerHeight: number;
		setComposerHeightThread: number;
		navigationReady: undefined;
		videoConfUpdated: string;
		roomReconnected: string;
		Toast: { message: string };
		LOADING_EVENT: ILoadingEvent;
		TWO_FACTOR: ITwoFactorRequest;
		LOCAL_AUTHENTICATE: ILocalAuthenticationRequest;
		CHANGE_PASSCODE: IChangePasscodeRequest;
		NotificationInApp: INotifierNotification;
		NewServer: { server: string };
		ROOM_REMOVED: { rid: string };
		INQUIRY_SUBSCRIBE: undefined;
		INQUIRY_UNSUBSCRIBE: undefined;
	};

export type TKeyEmitterEvent = keyof TEmitterEvents;

export const uikitViewEvent = (viewId: string): TUIKitViewEvent => `uikitView${viewId}`;

export const emitter = mitt<TEmitterEvents>();

// uncomment the line below to log all events
// emitter.on('*', (type, e) => console.log(type, e));
