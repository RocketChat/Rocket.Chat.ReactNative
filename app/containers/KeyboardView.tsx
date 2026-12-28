import { type ReactElement } from 'react';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '../theme';
import { screenBackgroundColor } from '../lib/methods/helpers/screenBackgroundColor';

interface IKeyboardViewProps {
	backgroundColor?: string;
	children: ReactElement[] | ReactElement;
	style?: StyleProp<ViewStyle>;
}

const KeyboardView = ({ backgroundColor, children, style }: IKeyboardViewProps) => {
	const { colors } = useTheme();
	return (
		<KeyboardAvoidingView
			style={[{ flex: 1, backgroundColor: backgroundColor || screenBackgroundColor(colors, 'surfaceRoom') }, style]}
			behavior='padding'>
			{children}
		</KeyboardAvoidingView>
	);
};

export default KeyboardView;
