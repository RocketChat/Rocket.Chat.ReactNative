import { type ReactElement, useLayoutEffect } from 'react';
import { type LayoutChangeEvent, StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { TOOLBAR_PADDING, toolbarRowHeight } from '~/containers/MessageComposer/constants';
import { type useToolbarExpansion } from '~/containers/MessageComposer/hooks/useToolbarExpansion';
import { useForgetFloatingToolbarHeight, useUpdateFloatingToolbarHeight } from '~/containers/MessageComposer/ComposerStore';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';

export const Container = ({
	children,
	hidden = false,
	expansion
}: {
	children: (ReactElement | null)[];
	hidden?: boolean;
	expansion?: ReturnType<typeof useToolbarExpansion>['style'];
}): ReactElement => {
	const { fontScaleLimited } = useResponsiveLayout();
	const updateFloatingToolbarHeight = useUpdateFloatingToolbarHeight();
	const forgetFloatingToolbarHeight = useForgetFloatingToolbarHeight();

	useLayoutEffect(() => forgetFloatingToolbarHeight, [forgetFloatingToolbarHeight]);

	const handleLayout = (event: LayoutChangeEvent) => updateFloatingToolbarHeight(event.nativeEvent.layout.height);

	return (
		<Animated.View
			onLayout={handleLayout}
			style={[styles.row, expansion ?? [styles.picker, { minHeight: toolbarRowHeight(fontScaleLimited) }]]}>
			{hidden ? null : children}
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
	}
});
