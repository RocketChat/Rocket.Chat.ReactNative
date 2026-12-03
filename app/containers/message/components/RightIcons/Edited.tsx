import { CustomIcon } from '~/containers/CustomIcon';
import { useIsEdited, useMessageText } from '~/containers/message/stores/MessageStore';
import { RightIconSlot } from './RightIconSlot';

const Edited = () => {
	const isEdited = useIsEdited();
	const { messageText } = useMessageText();

	if (!isEdited) {
		return null;
	}

	return (
		<RightIconSlot testID={`${messageText}-edited`}>
			<CustomIcon name='edit' size={16} />
		</RightIconSlot>
	);
};

export default Edited;
