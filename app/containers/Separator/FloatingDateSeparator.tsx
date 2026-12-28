import { memo, type ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { GlassSurface } from '~/containers/GlassSurface';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { DateSeparatorLabel } from './DateSeparator';

const TOP_MARGIN = 8;

const styles = StyleSheet.create({
	container: {
		position: 'absolute',
		left: 0,
		right: 0,
		alignItems: 'center'
	}
});

const FloatingDateSeparator = memo(
	({
		ts,
		opacity,
		firstDateVisible,
		topOffset = 0
	}: {
		ts?: Date | string | null;
		opacity: SharedValue<number>;
		firstDateVisible: SharedValue<boolean>;
		topOffset?: number;
	}): ReactElement | null => {
		const style = useAnimatedStyle(() => ({
			display: firstDateVisible.get() ? 'none' : 'flex',
			opacity: opacity.get()
		}));

		if (!ts) {
			return null;
		}

		return (
			<Animated.View
				pointerEvents='none'
				accessibilityElementsHidden
				importantForAccessibility='no-hide-descendants'
				style={[styles.container, { top: TOP_MARGIN + topOffset }, style]}>
				<GlassSurface shape='date'>
					<DateSeparatorLabel ts={ts} transparent={hasLiquidGlass} />
				</GlassSurface>
			</Animated.View>
		);
	}
);

export default FloatingDateSeparator;
