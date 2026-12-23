import { useContext, useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { type BlockContext } from '@rocket.chat/ui-kit';

import { FormTextInput } from '../TextInput/FormTextInput';
import { KitContext, useBlockContext } from './utils';
import { type IElement } from './interfaces';

const styles = StyleSheet.create({
	input: {
		marginBottom: 0
	},
	multiline: {
		height: 130
	}
});

export const PlainTextInput = ({ element, context }: { element: IElement; context: BlockContext }) => {
	const [{ loading, value, error }, action] = useBlockContext({ ...element, actionId: element.actionId || '' }, context);
	const { action: blockAction, appId: appIdFromContext, viewId, submitOnEnter } = useContext(KitContext);
	const { multiline, actionId, placeholder, blockId, appId, dispatchActionConfig } = element;
	const [pendingEnters, setPendingEnters] = useState(0);
	const typed = useRef(value);
	useEffect(() => {
		typed.current = value;
	}, [value]);

	let onSubmitEditing: (() => void) | undefined;
	if (!multiline) {
		if (Array.isArray(dispatchActionConfig) && dispatchActionConfig.includes('on_enter_pressed')) {
			onSubmitEditing = async () => {
				setPendingEnters(count => count + 1);
				try {
					await blockAction({ blockId, appId: appId || appIdFromContext, actionId, value: typed.current, viewId });
				} catch {
					// do nothing
				}
				setPendingEnters(count => count - 1);
			};
		} else if (submitOnEnter) {
			onSubmitEditing = () => submitOnEnter();
		}
	}

	return (
		<FormTextInput
			testID={actionId ? `uikit-input-${actionId}` : undefined}
			{...(placeholder && { placeholder: placeholder.text })}
			multiline={multiline}
			loading={loading || pendingEnters > 0}
			onChangeText={text => {
				typed.current = text;
				action({ value: text });
			}}
			onSubmitEditing={onSubmitEditing}
			inputStyle={multiline && styles.multiline}
			containerStyle={styles.input}
			value={value}
			error={{ error }}
		/>
	);
};
