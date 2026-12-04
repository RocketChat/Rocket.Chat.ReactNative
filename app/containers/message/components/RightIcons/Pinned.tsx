import { type ReactElement } from 'react';

import { CustomIcon } from '~/containers/CustomIcon';
import { useMessageField, useMessageText } from '~/containers/message/stores/MessageStore';
import { RightIconSlot } from './RightIconSlot';

const Pinned = (): ReactElement | null => {
	const pinned = useMessageField(item => item.pinned);
	const { messageText } = useMessageText();

	if (pinned) {
		return (
			<RightIconSlot>
				<CustomIcon testID={`${messageText}-pinned`} name='pin' size={16} />
			</RightIconSlot>
		);
	}
	return null;
};

export default Pinned;
