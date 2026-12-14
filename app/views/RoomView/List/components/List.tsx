import { useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AnimatedLegendList } from '@legendapp/list/reanimated';
import { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import NavBottomFAB from './NavBottomFAB';
import { StatusBarScrollToTop } from './StatusBarScrollToTop';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import { hasLiquidGlass } from '~/containers/GlassSurface';
import { type IListProps } from '~/views/RoomView/definitions';
import { SCROLL_LIMIT } from '../constants';
import { useIsAutocompleteVisible } from '~/containers/MessageComposer/ComposerStore';
import FloatingDateSeparator from '~/containers/Separator/FloatingDateSeparator';
import { useFloatingDate } from '../hooks/useFloatingDate';
import { useMessagesOnScreen } from '../hooks/useMessagesOnScreen';
import { useKeepBottomOnResize } from '../hooks/useKeepBottomOnResize';
import { useDrawDistance } from '../hooks/useDrawDistance';
import { RoomTopInsetContext } from '~/views/RoomView/stores/RoomTopInsetContext';

const getRowType = (_: unknown, index: number) => (index === 0 ? 'first' : 'message');
const FIRST_DATE_BOTTOM = 32;
const CACHED_HISTORY_ROW_HEIGHT = isIOS ? 80 : 56;
const FIRST_OPEN_ROW_HEIGHT = 56;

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
	initialMessageId,
	extraData,
	renderItem,
	onStartReached,
	jumpToBottom,
	onDragStart,
	isAnchored,
	isJumpScrolling
}: IListProps) => {
	const [estimatedItemSize] = useState(data.length > 1 ? CACHED_HISTORY_ROW_HEIGHT : FIRST_OPEN_ROW_HEIGHT);
	const [scrolledPastLimit, setScrolledPastLimit] = useState(false);
	const isAutocompleteVisible = useIsAutocompleteVisible();
	const topInset = useContext(RoomTopInsetContext);
	const wasScrolledPastLimit = useSharedValue(false);
	const firstDateVisible = useSharedValue(false);
	const { onLayout, onReady, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd } =
		useKeepBottomOnResize(listRef, dataKey, isJumpScrolling);
	const { drawDistance, widenAfterFirstPaint, beginDrag } = useDrawDistance(onScrollBeginDrag);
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
			if (hasLiquidGlass) {
				firstDateVisible.set(event.contentOffset.y + topInset <= FIRST_DATE_BOTTOM);
			}
			const distanceFromEnd = event.contentSize.height - event.layoutMeasurement.height - event.contentOffset.y;
			const isPastLimit = distanceFromEnd > SCROLL_LIMIT;
			if (isPastLimit !== wasScrolledPastLimit.get()) {
				wasScrolledPastLimit.set(isPastLimit);
				scheduleOnRN(setScrolledPastLimit, isPastLimit);
			}
		}
	});

	// Anchored window: loaded rows' bottom edge isn't the Live Tail, so force the FAB visible to keep a path back to live.
	const visible = scrolledPastLimit || isAnchored;
	const targetIndex = isAnchored && initialMessageId ? data.findIndex(message => message.id === initialMessageId) : -1;

	return (
		<View style={styles.list}>
			{isIOS && data.length > 0 ? <StatusBarScrollToTop listRef={listRef} onDragStart={onDragStart} /> : null}
			<AnimatedLegendList
				accessibilityElementsHidden={isAutocompleteVisible}
				importantForAccessibility={isAutocompleteVisible ? 'no-hide-descendants' : 'yes'}
				testID='room-view-messages'
				scrollsToTop={false}
				ref={listRef}
				data={data}
				dataKey={dataKey}
				onLayout={onLayout}
				onReady={onReady}
				onLoad={widenAfterFirstPaint}
				extraData={extraData}
				renderItem={renderItem}
				keyExtractor={item => item.id}
				getItemType={isIOS ? getRowType : undefined}
				style={styles.list}
				contentContainerStyle={styles.contentContainer}
				contentInset={{ top: topInset }}
				scrollIndicatorInsets={{ top: topInset }}
				contentInsetAdjustmentBehavior='never'
				automaticallyAdjustsScrollIndicatorInsets={false}
				alignItemsAtEnd
				initialScrollAtEnd={!isAnchored}
				initialScrollIndex={targetIndex >= 0 ? { index: targetIndex, viewPosition: 0.5 } : undefined}
				showImmediately
				recycleItems={false}
				maintainScrollAtEnd={!isAnchored}
				maintainVisibleContentPosition
				onStartReached={onStartReached}
				onStartReachedThreshold={0.5}
				estimatedItemSize={estimatedItemSize}
				drawDistance={drawDistance}
				scrollEventThrottle={16}
				onScroll={scrollHandler}
				onScrollBeginDrag={beginDrag}
				onScrollEndDrag={onScrollEndDrag}
				onMomentumScrollBegin={onMomentumScrollBegin}
				onMomentumScrollEnd={onMomentumScrollEnd}
				keyboardShouldPersistTaps='handled'
				keyboardDismissMode='interactive'
				viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs}
			/>
			<FloatingDateSeparator ts={ts} opacity={floatingDateOpacity} topOffset={topInset} firstDateVisible={firstDateVisible} />
			<NavBottomFAB visible={visible} onPress={jumpToBottom} />
		</View>
	);
};

export default List;
