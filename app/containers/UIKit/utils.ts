/* eslint-disable no-shadow */
import { BlockContext } from '@rocket.chat/ui-kit';
import { useContext, useState, createContext, type Dispatch, type SetStateAction } from 'react';

import { videoConfJoin } from '~/lib/methods/videoConf';
import { type IElement, type IText } from './interfaces';

export const textParser = ([{ text }]: IText[]) => text;

export const getInitialValue = ({ initialValue, initialOption }: Pick<IElement, 'initialValue' | 'initialOption'>) =>
	initialValue ?? (Array.isArray(initialOption) ? undefined : initialOption?.value);

const IMPLICIT_SUBMISSION_TYPES = ['datepicker', 'time_picker'];

const isImplicitSubmissionField = (element: any) =>
	element?.type === 'plain_text_input' ? !element.multiline : IMPLICIT_SUBMISSION_TYPES.includes(element?.type);

export const countImplicitSubmissionFields = (blocks?: unknown): number => {
	if (!Array.isArray(blocks)) return 0;
	const flattened = blocks.flatMap(block =>
		block?.type === 'conditional' ? (Array.isArray(block.render) ? block.render : []) : [block]
	);
	let count = 0;
	for (const block of flattened) {
		const candidates: any[] = [];
		if (block?.element) candidates.push(block.element);
		if (block?.type === 'actions' && Array.isArray(block.elements)) candidates.push(...block.elements);
		if (block?.accessory) candidates.push(block.accessory);
		count += candidates.filter(isImplicitSubmissionField).length;
	}
	return count;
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
			} catch {
				return false;
			} finally {
				setLoading(false);
			}
		}
	];
};
