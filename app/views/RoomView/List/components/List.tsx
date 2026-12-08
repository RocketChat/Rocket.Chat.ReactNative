import { useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AnimatedLegendList } from '@legendapp/list/reanimated';
import { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import NavBottomFAB from './NavBottomFAB';
import { type IListProps } from '~/views/RoomView/definitions';
import { SCROLL_LIMIT } from '../constants';
import { useIsAutocompleteVisible } from '~/containers/MessageComposer/ComposerStore';
import FloatingDateSeparator from '~/containers/Separator/FloatingDateSeparator';
import { useFloatingDate } from '../hooks/useFloatingDate';
import { useMessagesOnScreen } from '../hooks/useMessagesOnScreen';
import { useKeepBottomOnResize } from '../hooks/useKeepBottomOnResize';
import { RoomTopInsetContext } from '~/views/RoomView/stores/RoomTopInsetContext';

const styles = StyleSheet.create({
	list: {
		flex: 1
	},
	contentContainer: {
		paddingBottom: 10
	}
});

const List = ({
	listRef,
	data,
	dataKey,
	extraData,
	renderItem,
	onStartReached,
	jumpToBottom,
	onDragStart,
	isAnchored
}: IListProps) => {
	const [scrolledPastLimit, setScrolledPastLimit] = useState(false);
	const isAutocompleteVisible = useIsAutocompleteVisible();
	const topInset = useContext(RoomTopInsetContext);
	const wasScrolledPastLimit = useSharedValue(false);
	const wasAtEnd = useSharedValue(true);
	const { onLayout, onReady, setScrolling, setAtEnd } = useKeepBottomOnResize(listRef, dataKey);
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
			scheduleOnRN(setScrolling, true);
			scheduleOnRN(onDragStart);
		},
		onMomentumBegin: () => {
			onMomentumBegin();
			scheduleOnRN(setScrolling, true);
		},
		onEndDrag: () => {
			onEndDrag();
			scheduleOnRN(setScrolling, false);
		},
		onMomentumEnd: () => {
			onMomentumEnd();
			scheduleOnRN(setScrolling, false);
		},
		onScroll: event => {
			const distanceFromEnd = event.contentSize.height - event.layoutMeasurement.height - event.contentOffset.y;
			const isAtEnd = distanceFromEnd <= 1;
			if (isAtEnd !== wasAtEnd.get()) {
				wasAtEnd.set(isAtEnd);
				scheduleOnRN(setAtEnd, isAtEnd);
			}
			const isPastLimit = distanceFromEnd > SCROLL_LIMIT;
			if (isPastLimit !== wasScrolledPastLimit.get()) {
				wasScrolledPastLimit.set(isPastLimit);
				scheduleOnRN(setScrolledPastLimit, isPastLimit);
			}
		}
	});

	// Anchored window: loaded rows' bottom edge isn't the Live Tail, so force the FAB visible to keep a path back to live.
	const visible = scrolledPastLimit || isAnchored;

	return (
		<View style={styles.list}>
			<AnimatedLegendList
				accessibilityElementsHidden={isAutocompleteVisible}
				importantForAccessibility={isAutocompleteVisible ? 'no-hide-descendants' : 'yes'}
				testID='room-view-messages'
				ref={listRef}
				data={data}
				dataKey={dataKey}
				onLayout={onLayout}
				onReady={onReady}
				extraData={extraData}
				renderItem={renderItem}
				keyExtractor={item => item.id}
				style={styles.list}
				contentContainerStyle={styles.contentContainer}
				contentInset={{ top: topInset }}
				scrollIndicatorInsets={{ top: topInset }}
				contentInsetAdjustmentBehavior='never'
				automaticallyAdjustsScrollIndicatorInsets={false}
				alignItemsAtEnd
				initialScrollAtEnd
				recycleItems={false}
				maintainScrollAtEnd
				maintainVisibleContentPosition
				onStartReached={onStartReached}
				onStartReachedThreshold={0.5}
				estimatedItemSize={80}
				drawDistance={500}
				scrollEventThrottle={16}
				onScroll={scrollHandler}
				keyboardShouldPersistTaps='handled'
				keyboardDismissMode='interactive'
				viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs}
			/>
			<FloatingDateSeparator ts={ts} opacity={floatingDateOpacity} topOffset={topInset} />
			<NavBottomFAB visible={visible} onPress={jumpToBottom} />
		</View>
	);
};

export default List;
