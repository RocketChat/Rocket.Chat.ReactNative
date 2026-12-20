import MessageA11yOrder from '../MessageA11yOrder';
import MessageA11yIndex from '../MessageA11yIndex';
import Touch from './Touch';
import Message, { type TMessageProps } from '../Message/Message';
import { useLastFocusedMessageRef } from '~/lib/a11y/useLastFocusedMessageRef';
import { useMessageAccessibilityLabel } from '~/containers/message/hooks/useMessageAccessibilityLabel';
import { useMessageAccessibilityActions } from '~/containers/message/hooks/useMessageAccessibilityActions';
import { useMessageAccessibilityHint } from '~/containers/message/hooks/useMessageAccessibilityHint';
import { useIsBeingEdited } from '~/containers/message/stores/MessageActionStore';
import {
	useIsInfoMessage,
	useMessageId,
	useMessageLongPress,
	useMessagePress,
	useMessageStatus,
	useMessageTouchable
} from '~/containers/message/stores/MessageStore';

const TouchableMessage = (props: TMessageProps) => {
	const { ref: touchRef, markAsLastFocused } = useLastFocusedMessageRef();
	const { tappable } = useMessageTouchable();
	const id = useMessageId();
	const isBeingEdited = useIsBeingEdited(id);
	const onPressAction = useMessagePress();
	const onLongPress = useMessageLongPress();
	const accessibilityLabelValue = useMessageAccessibilityLabel();
	const accessibilityActions = useMessageAccessibilityActions(!tappable);
	const accessibilityHint = useMessageAccessibilityHint();

	let background: 'editing' | 'highlighted' | undefined;
	if (isBeingEdited) {
		background = 'editing';
	}
	if (props.highlighted) {
		background = 'highlighted';
	}

	const handleLongPress = () => {
		markAsLastFocused();
		onLongPress();
	};

	return (
		<MessageA11yOrder>
			<MessageA11yIndex index={1}>
				<Touch
					componentRef={touchRef}
					onLongPress={handleLongPress}
					onPress={onPressAction}
					disabled={!tappable}
					background={background}
					testID={isBeingEdited ? `message-editing-${id}` : undefined}
					accessible
					accessibilityRole='button'
					accessibilityLabel={accessibilityLabelValue}
					accessibilityHint={accessibilityHint}
					accessibilityActions={accessibilityActions}
					onAccessibilityAction={e => {
						if (e.nativeEvent.actionName === 'showActions') handleLongPress();
					}}>
					<Message isPreview={props.isPreview} />
				</Touch>
			</MessageA11yIndex>
		</MessageA11yOrder>
	);
};

const MessageTouchable = (props: TMessageProps) => {
	const isInfo = useIsInfoMessage();
	const { hasError } = useMessageStatus();

	if (hasError || isInfo) {
		return (
			<MessageA11yOrder>
				<Message isPreview={props.isPreview} />
			</MessageA11yOrder>
		);
	}

	return <TouchableMessage isPreview={props.isPreview} highlighted={props.highlighted} />;
};

export default MessageTouchable;
