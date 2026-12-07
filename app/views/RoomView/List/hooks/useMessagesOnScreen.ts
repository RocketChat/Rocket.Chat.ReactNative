import { useEffect, useState } from 'react';
import { type FlatListProps } from 'react-native';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { trackMessagesOnScreen } from '~/lib/methods/messagesOnScreen';

type TViewabilityConfigCallbackPair = NonNullable<FlatListProps<TAnyMessageModel>['viewabilityConfigCallbackPairs']>[number];

const rowKeyIsMessageId = (messageId: string) => messageId;

export const useMessagesOnScreen = (
	getRowKey: (messageId: string) => string = rowKeyIsMessageId
): TViewabilityConfigCallbackPair => {
	const [onScreenRowKeys] = useState(() => new Set<string>());

	useEffect(() => trackMessagesOnScreen(messageId => onScreenRowKeys.has(getRowKey(messageId))), [onScreenRowKeys, getRowKey]);

	const [viewabilityConfigCallbackPair] = useState<TViewabilityConfigCallbackPair>(() => ({
		viewabilityConfig: { itemVisiblePercentThreshold: 0 },
		onViewableItemsChanged: ({ viewableItems }) => {
			onScreenRowKeys.clear();
			viewableItems.forEach(({ isViewable, key }) => {
				if (isViewable) {
					onScreenRowKeys.add(key);
				}
			});
		}
	}));

	return viewabilityConfigCallbackPair;
};
