import { useTheme } from '~/theme';
import MessageA11yOrder from '../MessageA11yOrder';
import MessageA11yIndex from '../MessageA11yIndex';
import Touch from './Touch';
import Message, { type TMessageProps } from '../Message/Message';
import { useLastFocusedMessageRef } from '~/lib/a11y/useLastFocusedMessageRef';
import { useMessageAccessibilityLabel } from '~/containers/message/hooks/useMessageAccessibilityLabel';
import { useMessageAccessibilityActions } from '~/containers/message/hooks/useMessageAccessibilityActions';
import { useMessageAccessibilityHint } from '~/containers/message/hooks/useMessageAccessibilityHint';
import { useIsBeingEdited } from '~/containers/message/stores/MessageActionStore';
import { useUploadAccessibility } from '../UploadStatus';
import {
	useIsInfoMessage,
	useMessageId,
	useMessageLongPress,
	useMessagePress,
	useMessageStatus,
	useMessageTouchable
} from '~/containers/message/stores/MessageStore';

const MessageTouchable = (props: TMessageProps) => {
	const { colors } = useTheme();
	const { ref: touchRef, markAsLastFocused } = useLastFocusedMessageRef();
	const isInfo = useIsInfoMessage();
	const { hasError } = useMessageStatus();
	const { tappable } = useMessageTouchable();
	const id = useMessageId();
	const isBeingEdited = useIsBeingEdited(id);
	const onPressAction = useMessagePress();
	const onLongPress = useMessageLongPress();
	const accessibilityLabelValue = useMessageAccessibilityLabel();
	const accessibilityActions = useMessageAccessibilityActions(!tappable);
	const accessibilityHint = useMessageAccessibilityHint();
	const uploadAccessibility = useUploadAccessibility();

	let backgroundColor = undefined;
	if (isBeingEdited) {
		backgroundColor = colors.statusBackgroundWarning2;
	}
	if (props.highlighted) {
		backgroundColor = colors.surfaceNeutral;
	}

	if (hasError || isInfo) {
		return (
			<MessageA11yOrder>
				<Message isPreview={props.isPreview} />
			</MessageA11yOrder>
		);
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
					style={{ backgroundColor }}
					testID={isBeingEdited ? `message-editing-${id}` : undefined}
					accessible
					accessibilityRole='button'
					accessibilityLabel={
						uploadAccessibility ? `${accessibilityLabelValue}, ${uploadAccessibility.label}` : accessibilityLabelValue
					}
					accessibilityHint={accessibilityHint}
					accessibilityActions={
						uploadAccessibility ? [...(accessibilityActions ?? []), ...uploadAccessibility.actions] : accessibilityActions
					}
					onAccessibilityAction={e => {
						if (e.nativeEvent.actionName === 'showActions') handleLongPress();
						uploadAccessibility?.onAction(e);
					}}>
					<Message isPreview={props.isPreview} />
				</Touch>
			</MessageA11yIndex>
		</MessageA11yOrder>
	);
};

export default MessageTouchable;
