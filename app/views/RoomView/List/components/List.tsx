import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useIsScreenReaderEnabled } from '~/lib/hooks/useIsScreenReaderEnabled';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import scrollPersistTaps from '~/lib/methods/helpers/scrollPersistTaps';
import { isExternalKeyboardConnected } from '~/lib/methods/helpers/externalInput';
import { MESSAGE_COMPOSER_EXIT_FOCUS_NATIVE_ID } from '~/lib/constants/accessibility';
import InvertedScrollView from './InvertedScrollView';
import NavBottomFAB from './NavBottomFAB';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { type IListProps } from '~/views/RoomView/definitions';
import { SCROLL_LIMIT } from '../constants';
import { useFloatingComposerHeight, useIsAutocompleteVisible } from '~/containers/MessageComposer/ComposerStore';
import FloatingDateSeparator from '~/containers/Separator/FloatingDateSeparator';
import { useFloatingDate } from '../hooks/useFloatingDate';
import { useMessagesOnScreen } from '../hooks/useMessagesOnScreen';

const CONTENT_EDGE_PADDING = 10;

const AnimatedFlatList = Animated.createAnimatedComponent(FlatList<TAnyMessageModel>);

const styles = StyleSheet.create({
	list: {
		flex: 1
	},
	contentContainer: {
		paddingTop: CONTENT_EDGE_PADDING
	}
});

const List = ({ flatListRef, jumpToBottom, onDragStart, isAnchored, ...props }: IListProps) => {
	const [scrolledPastLimit, setScrolledPastLimit] = useState(false);
	const isAutocompleteVisible = useIsAutocompleteVisible();
	const floatingComposerHeight = useFloatingComposerHeight();
	const { bottom: bottomInset } = useSafeAreaInsets();
	const composerCoveredHeight = floatingComposerHeight ? floatingComposerHeight + bottomInset : 0;
	const wasScrolledPastLimit = useSharedValue(false);
	const {
		ts,
		opacity: floatingDateOpacity,
		scrollEvents: { onBeginDrag, onMomentumBegin, onEndDrag, onMomentumEnd },
		viewabilityConfigCallbackPairs: floatingDateViewabilityPairs
	} = useFloatingDate();
	const messagesOnScreenViewabilityPair = useMessagesOnScreen();
	const [viewabilityConfigCallbackPairs] = useState(() => [...floatingDateViewabilityPairs, messagesOnScreenViewabilityPair]);

	// Spelled out rather than spread: the worklets babel plugin has to see an object hook's properties statically.
	const scrollHandler = useAnimatedScrollHandler({
		onBeginDrag: () => {
			onBeginDrag();
			scheduleOnRN(onDragStart);
		},
		onMomentumBegin,
		onEndDrag,
		onMomentumEnd,
		onScroll: event => {
			const isPastLimit = event.contentOffset.y > SCROLL_LIMIT;
			if (isPastLimit !== wasScrolledPastLimit.get()) {
				wasScrolledPastLimit.set(isPastLimit);
				scheduleOnRN(setScrolledPastLimit, isPastLimit);
			}
		}
	});

	// Anchored window: loaded rows' bottom edge isn't the Live Tail, so force the FAB visible to keep a path back to live.
	const visible = scrolledPastLimit || !!isAnchored;

	const isScreenReaderEnabled = useIsScreenReaderEnabled();

	const renderScrollComponent = !isIOS && (isScreenReaderEnabled || isExternalKeyboardConnected());
	return (
		<View style={styles.list}>
			<AnimatedFlatList
				accessibilityElementsHidden={isAutocompleteVisible}
				importantForAccessibility={isAutocompleteVisible ? 'no-hide-descendants' : 'yes'}
				testID='room-view-messages'
				ref={flatListRef}
				keyExtractor={item => item.id}
				contentContainerStyle={
					composerCoveredHeight ? { paddingTop: CONTENT_EDGE_PADDING + composerCoveredHeight } : styles.contentContainer
				}
				style={styles.list}
				inverted
				renderScrollComponent={
					renderScrollComponent
						? props => <InvertedScrollView {...props} exitFocusNativeId={MESSAGE_COMPOSER_EXIT_FOCUS_NATIVE_ID} />
						: undefined
				}
				removeClippedSubviews={!isIOS}
				initialNumToRender={20}
				onEndReachedThreshold={0.5}
				maxToRenderPerBatch={5}
				windowSize={10}
				scrollEventThrottle={16}
				onScroll={scrollHandler}
				{...props}
				{...scrollPersistTaps}
				viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs}
			/>
			<FloatingDateSeparator ts={ts} opacity={floatingDateOpacity} />
			<NavBottomFAB visible={visible} onPress={jumpToBottom} bottomInset={composerCoveredHeight} />
		</View>
	);
};

export default List;
