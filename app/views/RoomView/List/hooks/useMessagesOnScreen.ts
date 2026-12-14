import { useEffect, useState } from 'react';
import { type FlatListProps } from 'react-native';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { trackMessagesOnScreen } from '~/lib/methods/messagesOnScreen';

type TViewabilityConfigCallbackPair = NonNullable<FlatListProps<TAnyMessageModel>['viewabilityConfigCallbackPairs']>[number];

export const useMessagesOnScreen = (): TViewabilityConfigCallbackPair => {
	const [onScreenMessageIds] = useState(() => new Set<string>());

	useEffect(() => trackMessagesOnScreen(onScreenMessageIds), [onScreenMessageIds]);

	const [viewabilityConfigCallbackPair] = useState<TViewabilityConfigCallbackPair>(() => ({
		viewabilityConfig: { itemVisiblePercentThreshold: 0 },
		onViewableItemsChanged: ({ viewableItems }) => {
			onScreenMessageIds.clear();
			viewableItems.forEach(({ isViewable, item }) => {
				if (isViewable && item) {
					onScreenMessageIds.add(item.id);
				}
			});
		}
	}));

	return viewabilityConfigCallbackPair;
};
