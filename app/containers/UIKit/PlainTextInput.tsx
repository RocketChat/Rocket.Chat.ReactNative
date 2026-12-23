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
	const [entering, setEntering] = useState(false);
	const pendingEnters = useRef(0);
	const typed = useRef(value);
	useEffect(() => {
		typed.current = value;
	}, [value]);

	let onSubmitEditing: (() => void) | undefined;
	if (!multiline) {
		if (Array.isArray(dispatchActionConfig) && dispatchActionConfig.includes('on_enter_pressed')) {
			onSubmitEditing = async () => {
				pendingEnters.current += 1;
				setEntering(true);
				try {
					await blockAction({ blockId, appId: appId || appIdFromContext, actionId, value: typed.current, viewId });
				} catch {
					// do nothing
				}
				pendingEnters.current -= 1;
				if (pendingEnters.current === 0) {
					setEntering(false);
				}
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
			loading={loading || entering}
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
