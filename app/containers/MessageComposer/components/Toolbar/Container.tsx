import { type ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { TOOLBAR_PADDING } from '~/containers/MessageComposer/constants';
import { type useToolbarExpansion } from '~/containers/MessageComposer/hooks/useToolbarExpansion';

export const Container = ({
	children,
	hidden = false,
	expansion
}: {
	children: (ReactElement | null)[];
	hidden?: boolean;
	expansion?: ReturnType<typeof useToolbarExpansion>;
}): ReactElement => (
	<Animated.View
		pointerEvents={hidden ? 'none' : 'auto'}
		accessibilityElementsHidden={hidden}
		importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
		style={[styles.row, expansion ?? styles.picker]}>
		{children}
	</Animated.View>
);

const styles = StyleSheet.create({
	row: {
		flexDirection: 'row',
		alignItems: 'center'
	},
	picker: {
		paddingVertical: TOOLBAR_PADDING
	}
});
