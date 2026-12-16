import { useEffect, useState } from 'react';
import { type ViewabilityConfigCallbackPair } from '@legendapp/list/react-native';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { trackMessagesOnScreen } from '~/lib/methods/messagesOnScreen';

type TViewabilityConfigCallbackPair = ViewabilityConfigCallbackPair<TAnyMessageModel>;

export const useMessagesOnScreen = (): TViewabilityConfigCallbackPair => {
	const [onScreenMessageIds] = useState(() => new Set<string>());

	useEffect(() => trackMessagesOnScreen(onScreenMessageIds), [onScreenMessageIds]);

	const [viewabilityConfigCallbackPair] = useState<TViewabilityConfigCallbackPair>(() => ({
		viewabilityConfig: { id: 'messages-on-screen', itemVisiblePercentThreshold: 0 },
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
