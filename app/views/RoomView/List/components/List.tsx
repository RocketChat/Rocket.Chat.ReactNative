import { useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AnimatedLegendList } from '@legendapp/list/reanimated';
import { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoomListAnchor } from '~modules/room-list-anchor';
import NavBottomFAB from './NavBottomFAB';
import { StatusBarScrollToTop } from './StatusBarScrollToTop';
import { hasLiquidGlass, isIOS } from '~/lib/methods/helpers/deviceInfo';
import { type IListProps } from '~/views/RoomView/definitions';
import { MessageTypeLoad } from '~/lib/constants/messageTypeLoad';
import { QUERY_SIZE, SCROLL_LIMIT } from '../constants';
import { getJumpPosition } from '../getJumpPosition';
import { useFloatingComposerOverlap, useIsAutocompleteVisible } from '~/containers/MessageComposer/ComposerStore';
import { useComposerSafeAreaDrop } from '~/containers/MessageComposer/hooks/useComposerSafeAreaDrop';
import FloatingDateSeparator from '~/containers/Separator/FloatingDateSeparator';
import { useFloatingDate } from '../hooks/useFloatingDate';
import { useMessagesOnScreen } from '../hooks/useMessagesOnScreen';
import { useKeepBottomOnResize } from '../hooks/useKeepBottomOnResize';
import { useDrawDistance } from '../hooks/useDrawDistance';
import { RoomTopInsetContext } from '~/views/RoomView/stores/RoomTopInsetContext';

const getRowType = (_: unknown, index: number) => (index === 0 ? 'first' : 'message');
const maintainLiveTail = { on: { dataChange: true, footerLayout: true, itemLayout: true, layout: false } } as const;
const FIRST_DATE_BOTTOM = 32;
const CACHED_HISTORY_ROW_HEIGHT = isIOS ? 80 : 56;
const FIRST_OPEN_ROW_HEIGHT = 56;

const styles = StyleSheet.create({
	list: {
		flex: 1
	},
	contentContainer: {
		paddingBottom: 10,
		minHeight: 0,
		flexGrow: 1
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
	const floatingComposerOverlap = useFloatingComposerOverlap();
	const { bottom: bottomInset } = useSafeAreaInsets();
	const safeAreaDrop = useComposerSafeAreaDrop();
	const composerCoveredHeight = floatingComposerOverlap ? floatingComposerOverlap + bottomInset - safeAreaDrop : 0;
	const topInset = useContext(RoomTopInsetContext);
	const oldestMessageType = data[0]?.t;
	const canLoadOlderMessages =
		data.length >= QUERY_SIZE ||
		oldestMessageType === MessageTypeLoad.MORE ||
		oldestMessageType === MessageTypeLoad.PREVIOUS_CHUNK;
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
				firstDateVisible.set(event.contentOffset.y <= FIRST_DATE_BOTTOM);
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
			<RoomListAnchor style={styles.list} enabled={!isAnchored}>
				<AnimatedLegendList
					accessibilityElementsHidden={isAutocompleteVisible}
					importantForAccessibility={isAutocompleteVisible ? 'no-hide-descendants' : 'yes'}
					testID='room-view-messages'
					scrollsToTop={false}
					ref={listRef}
					data={data}
					dataKey={dataKey}
					onLayout={isAnchored ? onLayout : undefined}
					onReady={onReady}
					onLoad={widenAfterFirstPaint}
					extraData={extraData}
					renderItem={renderItem}
					keyExtractor={item => item.id}
					getItemType={isIOS ? getRowType : undefined}
					style={styles.list}
					contentContainerStyle={[styles.contentContainer, { paddingTop: topInset }]}
					scrollIndicatorInsets={{ top: topInset, bottom: composerCoveredHeight }}
					ListFooterComponent={composerCoveredHeight ? <View style={{ height: composerCoveredHeight }} /> : undefined}
					bounces={!canLoadOlderMessages}
					contentInsetAdjustmentBehavior='never'
					automaticallyAdjustsScrollIndicatorInsets={false}
					alignItemsAtEnd
					initialScrollAtEnd={!isAnchored}
					initialScrollIndex={targetIndex >= 0 ? { index: targetIndex, ...getJumpPosition(topInset) } : undefined}
					showImmediately
					recycleItems={false}
					maintainScrollAtEnd={isAnchored ? false : maintainLiveTail}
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
			</RoomListAnchor>
			<FloatingDateSeparator ts={ts} opacity={floatingDateOpacity} topOffset={topInset} firstDateVisible={firstDateVisible} />
			<NavBottomFAB visible={visible} onPress={jumpToBottom} bottomInset={composerCoveredHeight} />
		</View>
	);
};

export default List;
