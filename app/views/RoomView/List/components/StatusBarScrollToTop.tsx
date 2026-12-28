import { type ComponentRef, useContext, useRef } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

import { type TListRef } from '~/views/RoomView/definitions';
import { RoomTopInsetContext } from '~/views/RoomView/stores/RoomTopInsetContext';

const RESPONDER_HEIGHT = 4;
const RESTING_OFFSET = 12;

const styles = StyleSheet.create({
	responder: { position: 'absolute', top: '50%', width: '100%', height: RESPONDER_HEIGHT },
	content: { height: RESPONDER_HEIGHT + RESTING_OFFSET }
});

export const StatusBarScrollToTop = ({ listRef, onDragStart }: { listRef: TListRef; onDragStart: () => void }) => {
	const responder = useRef<ComponentRef<typeof ScrollView>>(null);
	const focused = useIsFocused();
	const topInset = useContext(RoomTopInsetContext);
	const armed = useRef(false);
	const reset = () => responder.current?.scrollTo({ y: RESTING_OFFSET, animated: false });
	const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
		if (nativeEvent.contentOffset.y >= RESTING_OFFSET) {
			armed.current = true;
			return;
		}
		if (!armed.current) {
			return;
		}
		armed.current = false;
		const list = listRef.current;
		if (!list || list.getState().isAtStart) {
			return;
		}
		onDragStart();
		list.cancelScroll();
		list.scrollToIndex({ index: 0, animated: list.getState().startBuffered === 0, ...(topInset && { viewOffset: topInset }) });
	};

	return (
		<ScrollView
			ref={responder}
			accessibilityElementsHidden
			style={styles.responder}
			onContentSizeChange={reset}
			contentInsetAdjustmentBehavior='never'
			automaticallyAdjustContentInsets={false}
			showsVerticalScrollIndicator={false}
			scrollsToTop={focused}
			scrollEventThrottle={16}
			onScroll={onScroll}
			onScrollToTop={reset}>
			<View style={styles.content} />
		</ScrollView>
	);
};
