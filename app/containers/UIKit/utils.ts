/* eslint-disable no-shadow */
import { BlockContext } from '@rocket.chat/ui-kit';
import { useContext, useState, createContext, type Dispatch, type SetStateAction } from 'react';

import I18n from '~/i18n';
import { showToast } from '~/lib/methods/helpers/showToast';
import log from '~/lib/methods/helpers/log';
import { videoConfJoin } from '~/lib/methods/videoConf';
import { type IElement, type IText } from './interfaces';

export const textParser = ([{ text }]: IText[]) => text;

export const getInitialValue = ({ initialValue, initialOption }: Pick<IElement, 'initialValue' | 'initialOption'>) =>
	initialValue ?? (Array.isArray(initialOption) ? undefined : initialOption?.value);

export const defaultContext: any = {
	action: (...args: any) => console.log(args),
	state: console.log,
	appId: '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz',
	errors: {}
};

export const KitContext = createContext(defaultContext);

type TObjectReturn = {
	loading: boolean;
	setLoading: Dispatch<SetStateAction<boolean>>;
	error: any;
	value: any;
	language: any;
};

type TFunctionReturn = (value: any) => Promise<boolean>;

type TReturn = [TObjectReturn, TFunctionReturn];

interface IUseBlockContext {
	blockId?: string;
	actionId: string;
	appId?: string;
	initialValue?: string;
	initialOption?: IElement['initialOption'];
	url?: string;
}

export const useBlockContext = (
	{ blockId, actionId, appId, initialValue, initialOption }: IUseBlockContext,
	context: BlockContext
): TReturn => {
	const { action, appId: appIdFromContext, viewId, state, language, errors, values = {} } = useContext(KitContext);
	const { value = getInitialValue({ initialValue, initialOption }) } = values[actionId] || {};
	const [loading, setLoading] = useState(false);

	const error = errors && actionId && errors[actionId];

	const isAction = [BlockContext.SECTION, BlockContext.ACTION].includes(context);

	return [
		{
			loading,
			setLoading,
			value,
			error,
			language
		},
		async ({ value }: any) => {
			if (isAction && appId === 'videoconf-core' && blockId) {
				await videoConfJoin(blockId);
				return true;
			}
			setLoading(true);
			try {
				await (isAction
					? action({ blockId, appId: appId || appIdFromContext, actionId, value, viewId })
					: state({ blockId, appId, actionId, value }));
				return true;
			} catch (e) {
				log(e);
				showToast(I18n.t('App_action_error'));
				return false;
			} finally {
				setLoading(false);
			}
		}
	];
};
