import { settings } from '@rocket.chat/sdk';

import { TWO_FACTOR } from '~/lib/constants/twoFactor';
import { emitter, type TTwoFactorMethod } from '~/lib/methods/helpers/emitter';
import { type ILoginCredentials } from '~/definitions/ILoginCredentials';
import { TwoFactorCancelledError } from './twoFactorCancelled';

interface ITwoFactor {
	method: TTwoFactorMethod;
	invalid: boolean;
	params?: ILoginCredentials;
}

export const twoFactor = ({ method, invalid, params }: ITwoFactor): Promise<{ twoFactorCode: string; twoFactorMethod: string }> =>
	new Promise((resolve, reject) => {
		emitter.emit(TWO_FACTOR, {
			method,
			invalid,
			params,
			cancel: () => reject(new TwoFactorCancelledError()),
			submit: (code: string) => {
				settings.customHeaders = {
					...settings.customHeaders,
					'x-2fa-code': code,
					'x-2fa-method': method
				};
				resolve({ twoFactorCode: code, twoFactorMethod: method });
			}
		});
	});
