import { type ViewProps } from 'react-native';
import { requireNativeView } from 'expo';

interface IRoomListAnchorProps extends ViewProps {
	enabled: boolean;
	coveredHeight: number;
}

export const RoomListAnchor = requireNativeView<IRoomListAnchorProps>('RoomListAnchor');
