import { CustomIcon } from '~/containers/CustomIcon';
import { useMessageText } from '~/containers/message/stores/MessageStore';
import { RightIconSlot } from './RightIconSlot';

const Translated = () => {
	const { isTranslated } = useMessageText();

	if (!isTranslated) {
		return null;
	}

	return (
		<RightIconSlot>
			<CustomIcon name='language' size={16} />
		</RightIconSlot>
	);
};

export default Translated;
