type TIsMessageOnScreen = (messageId: string) => boolean;

const onScreenChecksByList = new Set<TIsMessageOnScreen>();

export const trackMessagesOnScreen = (isOnScreen: TIsMessageOnScreen) => {
	onScreenChecksByList.add(isOnScreen);
	return () => {
		onScreenChecksByList.delete(isOnScreen);
	};
};

export const isMessageOnScreen = (messageId: string) => [...onScreenChecksByList].some(isOnScreen => isOnScreen(messageId));
