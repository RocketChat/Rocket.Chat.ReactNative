/* eslint-disable no-shadow */
import { BlockContext } from '@rocket.chat/ui-kit';
import { useContext, useState, createContext, type Dispatch, type SetStateAction } from 'react';

import { videoConfJoin } from '~/lib/methods/videoConf';
import { type IElement, type IText } from './interfaces';

export const textParser = ([{ text }]: IText[]) => text;

const TIME_PATTERN = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

export const parseTime = (time?: unknown): Date | undefined => {
	const match = typeof time === 'string' ? TIME_PATTERN.exec(time) : null;
	if (!match) {
		return undefined;
	}
	return new Date(Date.UTC(2000, 0, 1, Number(match[1]), Number(match[2])));
};

export const getInitialValue = ({
	initialValue,
	initialOption,
	initialTime
}: Pick<IElement, 'initialValue' | 'initialOption' | 'initialTime'>) => {
	const seeded = initialValue ?? (Array.isArray(initialOption) ? undefined : initialOption?.value);
	return seeded ?? (parseTime(initialTime) ? initialTime : undefined) ?? seeded;
};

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
	initialTime?: string;
	url?: string;
}

export const useBlockContext = (
	{ blockId, actionId, appId, initialValue, initialOption, initialTime }: IUseBlockContext,
	context: BlockContext
): TReturn => {
	const { action, appId: appIdFromContext, viewId, state, language, errors, values = {} } = useContext(KitContext);
	const { value = getInitialValue({ initialValue, initialOption, initialTime }) } = values[actionId] || {};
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
			} catch {
				return false;
			} finally {
				setLoading(false);
			}
		}
	];
};
