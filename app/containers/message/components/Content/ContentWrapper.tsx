import { type ReactNode } from 'react';
import { styled, View } from '@tamagui/core';

import { useMessageStatus, useMessageText } from '~/containers/message/stores/MessageStore';

const ContentContainer = styled(View, {
	variants: {
		temporary: {
			true: { opacity: 0.3 }
		}
	} as const
});

const ContentWrapper = ({ children }: { children: ReactNode }) => {
	const { isTemp } = useMessageStatus();
	const { messageText } = useMessageText();

	return (
		<ContentContainer temporary={isTemp} testID={`message-content-${messageText || ''}`}>
			{children}
		</ContentContainer>
	);
};

export default ContentWrapper;
