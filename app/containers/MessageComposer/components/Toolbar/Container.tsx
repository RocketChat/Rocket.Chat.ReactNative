import { type ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { TOOLBAR_PADDING, toolbarRowHeight } from '~/containers/MessageComposer/constants';
import { type useToolbarExpansion } from '~/containers/MessageComposer/hooks/useToolbarExpansion';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';

export const Container = ({
	children,
	hidden = false,
	expansion
}: {
	children: (ReactElement | null)[];
	hidden?: boolean;
	expansion?: ReturnType<typeof useToolbarExpansion>;
}): ReactElement => {
	const { fontScaleLimited } = useResponsiveLayout();

	return (
		<Animated.View
			pointerEvents={hidden ? 'none' : 'auto'}
			accessibilityElementsHidden={hidden}
			importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
			style={[
				styles.row,
				expansion ?? [styles.picker, { minHeight: toolbarRowHeight(fontScaleLimited) }],
				hidden && styles.collapsed
			]}>
			{children}
		</Animated.View>
	);
};

const styles = StyleSheet.create({
	row: {
		flexDirection: 'row',
		alignItems: 'center'
	},
	picker: {
		paddingVertical: TOOLBAR_PADDING
	},
	collapsed: {
		display: 'none'
	}
});
