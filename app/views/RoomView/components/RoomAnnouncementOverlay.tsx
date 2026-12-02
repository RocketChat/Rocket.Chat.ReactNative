import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { RoomAnnouncementBanner } from './RoomAnnouncementBanner';

const styles = StyleSheet.create({
	overlay: {
		position: 'absolute',
		left: 0,
		right: 0
	}
});

interface IRoomAnnouncementOverlayProps {
	top: number;
	onLayout: (event: LayoutChangeEvent) => void;
}

export const RoomAnnouncementOverlay = ({ top, onLayout }: IRoomAnnouncementOverlayProps) => (
	<View style={[styles.overlay, { top }]} onLayout={onLayout}>
		<RoomAnnouncementBanner />
	</View>
);
