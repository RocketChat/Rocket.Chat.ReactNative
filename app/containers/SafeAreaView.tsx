import { memo, type ReactElement } from 'react';
import { StyleSheet, type ViewProps } from 'react-native';
import { SafeAreaView as SafeAreaContext } from 'react-native-safe-area-context';

import { themes } from '../lib/constants/colors';
import { useTheme } from '../theme';
import { screenBackgroundColor } from '../lib/methods/helpers/screenBackgroundColor';

const styles = StyleSheet.create({
	view: {
		flex: 1
	}
});

type SupportedChildren = ReactElement | ReactElement[] | null;
type TSafeAreaViewChildren = SupportedChildren | SupportedChildren[];

interface ISafeAreaView extends ViewProps {
	vertical?: boolean;
	children: TSafeAreaViewChildren;
}

const SafeAreaView = memo(({ style, children, vertical = true, ...props }: ISafeAreaView) => {
	const { theme } = useTheme();
	return (
		<SafeAreaContext
			style={[styles.view, { backgroundColor: screenBackgroundColor(themes[theme], 'surfaceHover') }, style]}
			edges={vertical ? ['right', 'left'] : undefined}
			{...props}>
			{children}
		</SafeAreaContext>
	);
});

export default SafeAreaView;
