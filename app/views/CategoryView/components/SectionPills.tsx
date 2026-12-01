import { type ComponentRef, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { haptics } from '~/lib/methods/helpers/haptics';
import { useTheme } from '~/theme';
import { type ISectionPills } from './types';
import SectionPill from './SectionPill';

const HORIZONTAL_PADDING = 16;

const SectionPills = ({ sections, selectedHeader, onSelect }: ISectionPills) => {
	const { colors } = useTheme();
	const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);
	const [initialHeader] = useState(selectedHeader);
	const hasScrolledToInitialSelection = useRef(false);

	const scrollToInitialSelection = (event: LayoutChangeEvent) => {
		if (hasScrolledToInitialSelection.current) {
			return;
		}
		hasScrolledToInitialSelection.current = true;
		scrollViewRef.current?.scrollTo({ x: event.nativeEvent.layout.x - HORIZONTAL_PADDING, animated: false });
	};

	const selectWithHaptic = (header: string, title: string) => {
		if (header !== selectedHeader) {
			haptics.selection();
		}
		onSelect(header, title);
	};

	return (
		<ScrollView
			ref={scrollViewRef}
			horizontal
			showsHorizontalScrollIndicator={false}
			accessibilityRole='tablist'
			style={[styles.container, { backgroundColor: colors.surfaceTint }]}
			contentContainerStyle={styles.content}
			testID='category-view-sections'>
			{sections.map(({ header, title }) => (
				<View key={header} onLayout={header === initialHeader ? scrollToInitialSelection : undefined}>
					<SectionPill header={header} title={title} selected={header === selectedHeader} onSelect={selectWithHaptic} />
				</View>
			))}
		</ScrollView>
	);
};

const styles = StyleSheet.create({
	container: {
		flexGrow: 0,
		flexShrink: 0
	},
	content: {
		gap: 8,
		paddingHorizontal: HORIZONTAL_PADDING,
		paddingVertical: 16,
		alignItems: 'center'
	}
});

export default SectionPills;
