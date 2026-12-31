const onScreenMessageIdsByList = new Set<ReadonlySet<string>>();

export const trackMessagesOnScreen = (onScreenMessageIds: ReadonlySet<string>) => {
	onScreenMessageIdsByList.add(onScreenMessageIds);
	return () => {
		onScreenMessageIdsByList.delete(onScreenMessageIds);
	};
};

export const isMessageOnScreen = (messageId: string) =>
	[...onScreenMessageIdsByList].some(onScreenMessageIds => onScreenMessageIds.has(messageId));
