import { useShallow } from 'zustand/react/shallow';
import { useStore } from 'zustand';

import { getRoomTitle } from '~/lib/methods/helpers/getRoomTitle';
import { isGroupChat } from '~/lib/methods/helpers/isGroupChat';
import { isInviteSubscription } from '~/lib/methods/isInviteSubscription';
import { type IOmnichannelSource } from '~/definitions/IRoom';
import { type ISubscription, type IVisitor } from '~/definitions/ISubscription';
import { type IUserChannel } from '~/definitions/IMessage';
import { useDiscussionChannels } from '~/lib/hooks/useDiscussionChannels';
import { type RoomStore } from '../definitions';
import { fromSubscription } from '../stores/RoomStoreContext';

export interface IHeaderFields {
	prid?: string;
	title: string;
	titleChannels?: IUserChannel[];
	parentTitle: string;
	teamMain: boolean;
	subtitle?: string;
	type: string;
	visitor?: IVisitor;
	isGroupChat: boolean;
	sourceType?: IOmnichannelSource;
	abacAttributes: ISubscription['abacAttributes'];
	disabled: boolean;
}

export const useHeaderFields = (roomStore: RoomStore, tmid?: string, threadName?: string): IHeaderFields => {
	const titleChannels = useDiscussionChannels({ text: tmid ? threadName : undefined, messageId: tmid });

	return useStore(
		roomStore,
		useShallow((s): IHeaderFields => {
			const room = s.room;
			const title = tmid ? (threadName ?? '') : getRoomTitle(room);
			const parentTitle = tmid ? getRoomTitle(room) : '';

			return {
				prid: room?.prid,
				title,
				titleChannels,
				teamMain: fromSubscription(r => !!r.teamMain, false)(s),
				parentTitle,
				subtitle: fromSubscription(r => r.topic, undefined)(s),
				type: room?.t,
				visitor: fromSubscription(r => r.visitor, undefined)(s),
				isGroupChat: fromSubscription(r => isGroupChat(r), false)(s),
				sourceType: fromSubscription(r => r.source, undefined)(s),
				abacAttributes: fromSubscription(r => r.abacAttributes, undefined)(s),
				disabled: fromSubscription(r => isInviteSubscription(r), false)(s)
			};
		})
	);
};
