import { createContext, useContext, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { createStore, useStore } from 'zustand';
import { type StoreApi } from 'zustand';

import { type IMessage } from '~/definitions/IMessage';
import { type IMessageEditAttachment } from '~/definitions/IAttachment';

export type ComposerState = {
	roomTitle: string;
	rid?: string;
	t?: string;
	tmid?: string;
	sharing?: boolean;
	isAutocompleteVisible: boolean;
	floatingComposerOverlap: number;
	editCancel?: () => void;
	editRequest?: (message: Pick<IMessage, 'id' | 'msg' | 'rid'> & { attachments?: IMessageEditAttachment[] }) => Promise<void>;
	onRemoveQuoteMessage?: (messageId: string) => void;
	onSendMessage?: (message?: string, tshow?: boolean) => void;
	updateAutocompleteVisible: (updatedAutocompleteVisible: boolean) => void;
	updateFloatingComposerHeight: (height: number) => void;
	updateFloatingToolbarHeight: (height: number) => void;
	forgetFloatingToolbarHeight: () => void;
};

export type TComposerExternalState = Omit<
	ComposerState,
	| 'isAutocompleteVisible'
	| 'updateAutocompleteVisible'
	| 'floatingComposerOverlap'
	| 'updateFloatingComposerHeight'
	| 'updateFloatingToolbarHeight'
	| 'forgetFloatingToolbarHeight'
>;
export type ComposerStore = StoreApi<ComposerState>;

export const createComposerStore = (initial: TComposerExternalState) =>
	createStore<ComposerState>()(set => {
		const floatingLayout = { composerHeight: 0, toolbarHeight: 0 };
		const publishOverlap = () =>
			set({
				floatingComposerOverlap: floatingLayout.composerHeight ? floatingLayout.composerHeight - floatingLayout.toolbarHeight : 0
			});

		return {
			...initial,
			isAutocompleteVisible: false,
			updateAutocompleteVisible: (isAutocompleteVisible: boolean) => set({ isAutocompleteVisible }),
			floatingComposerOverlap: 0,
			updateFloatingComposerHeight: (height: number) => {
				floatingLayout.composerHeight = height;
				publishOverlap();
			},
			updateFloatingToolbarHeight: (height: number) => {
				floatingLayout.toolbarHeight = height;
				publishOverlap();
			},
			forgetFloatingToolbarHeight: () => {
				floatingLayout.toolbarHeight = 0;
			}
		};
	});

export const ComposerStoreContext = createContext<ComposerStore | null>(null);

export const useComposerStoreApi = (): ComposerStore => {
	const store = useContext(ComposerStoreContext);
	if (!store) {
		throw new Error('Composer store hooks must be used within a ComposerProvider');
	}
	return store;
};

const useComposerStore = <T,>(selector: (state: ComposerState) => T): T => useStore(useComposerStoreApi(), selector);

export const ComposerProvider = ({ children, ...state }: { children: ReactNode } & TComposerExternalState): ReactElement => {
	const [store] = useState(() => createComposerStore(state));

	useEffect(() => {
		const current = store.getState();
		const changedFields = Object.fromEntries(
			Object.entries(state).filter(([field, value]) => current[field as keyof ComposerState] !== value)
		) as Partial<ComposerState>;
		if (Object.keys(changedFields).length) {
			store.setState(changedFields);
		}
	}, [store, state]);

	return <ComposerStoreContext.Provider value={store}>{children}</ComposerStoreContext.Provider>;
};

export const useComposerRid = (): ComposerState['rid'] => useComposerStore(s => s.rid);
export const useComposerType = (): ComposerState['t'] => useComposerStore(s => s.t);
export const useComposerTmid = (): ComposerState['tmid'] => useComposerStore(s => s.tmid);
export const useComposerRoomTitle = (): ComposerState['roomTitle'] => useComposerStore(s => s.roomTitle);
export const useComposerSharing = (): ComposerState['sharing'] => useComposerStore(s => s.sharing);
export const useIsAutocompleteVisible = (): ComposerState['isAutocompleteVisible'] =>
	useComposerStore(s => s.isAutocompleteVisible);
export const useFloatingComposerOverlap = (): ComposerState['floatingComposerOverlap'] =>
	useComposerStore(s => s.floatingComposerOverlap);
export const useEditCancel = (): ComposerState['editCancel'] => useComposerStore(s => s.editCancel);
export const useEditRequest = (): ComposerState['editRequest'] => useComposerStore(s => s.editRequest);
export const useOnRemoveQuoteMessage = (): ComposerState['onRemoveQuoteMessage'] => useComposerStore(s => s.onRemoveQuoteMessage);
export const useOnSendMessage = (): ComposerState['onSendMessage'] => useComposerStore(s => s.onSendMessage);
export const useUpdateFloatingComposerHeight = (): ComposerState['updateFloatingComposerHeight'] =>
	useComposerStore(s => s.updateFloatingComposerHeight);
export const useUpdateFloatingToolbarHeight = (): ComposerState['updateFloatingToolbarHeight'] =>
	useComposerStore(s => s.updateFloatingToolbarHeight);
export const useForgetFloatingToolbarHeight = (): ComposerState['forgetFloatingToolbarHeight'] =>
	useComposerStore(s => s.forgetFloatingToolbarHeight);
export const useUpdateAutocompleteVisible = (): ComposerState['updateAutocompleteVisible'] =>
	useComposerStore(s => s.updateAutocompleteVisible);
