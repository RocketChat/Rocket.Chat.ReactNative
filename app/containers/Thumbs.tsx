import { memo } from 'react';
import { FlatList, Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { RectButton } from '~/containers/GestureButtons';
import { BUTTON_HIT_SLOP } from './message/utils';
import { CustomIcon } from './CustomIcon';
import { useTheme } from '../theme';
import { useLocalVideoThumbnail } from '~/lib/hooks/useLocalVideoThumbnail';
import { type IShareAttachment } from '../definitions/IAttachment';
import Touch from './Touch';

export const THUMBS_HEIGHT = 74;

const THUMB_SIZE = 64;
const COMPACT_THUMB_SIZE = 44;
const ITEM_TOP_PADDING = 8;
const COMPACT_BOTTOM_SPACING = 12;

const compactStyles = StyleSheet.create({
	list: {
		height: ITEM_TOP_PADDING + COMPACT_THUMB_SIZE + COMPACT_BOTTOM_SPACING
	},
	thumb: {
		width: COMPACT_THUMB_SIZE,
		height: COMPACT_THUMB_SIZE
	},
	item: {
		marginRight: 12
	},
	removeButton: {
		width: 22,
		height: 22,
		borderRadius: 11
	},
	removeView: {
		width: 22,
		height: 22,
		borderRadius: 11
	}
});

const styles = StyleSheet.create({
	list: {
		height: THUMBS_HEIGHT,
		paddingHorizontal: 8
	},
	dangerIcon: {
		position: 'absolute',
		right: 16,
		bottom: 0
	},
	removeButton: {
		position: 'absolute',
		right: -5,
		width: 28,
		height: 28,
		borderWidth: 2,
		borderRadius: 14,
		alignItems: 'center',
		justifyContent: 'center'
	},
	removeView: {
		width: 28,
		height: 28,
		borderWidth: 2,
		borderRadius: 14,
		alignItems: 'center',
		justifyContent: 'center'
	},
	item: {
		paddingTop: ITEM_TOP_PADDING,
		marginRight: 16
	},
	thumb: {
		width: THUMB_SIZE,
		height: THUMB_SIZE,
		borderRadius: 4,
		overflow: 'hidden',
		alignItems: 'center',
		justifyContent: 'center',
		borderWidth: 1
	}
});

const ThumbContent = memo(({ path, mime, compact }: { path: string; mime?: string; compact?: boolean }) => {
	const { colors } = useTheme();
	const thumbStyle = [styles.thumb, compact && compactStyles.thumb];
	const isVideo = !!mime?.startsWith('video/');
	const videoThumbnail = useLocalVideoThumbnail(isVideo ? path : null);
	const imageUri = mime?.startsWith('image/') ? path : videoThumbnail;

	if (imageUri) {
		return <Image source={{ uri: imageUri }} style={[thumbStyle, { borderColor: colors.strokeLight }]} />;
	}

	return (
		<View style={[thumbStyle, { borderColor: colors.strokeLight, backgroundColor: colors.surfaceNeutral }]}>
			<CustomIcon name={isVideo ? 'video' : 'attach'} size={compact ? 20 : 28} color={colors.badgeBackgroundLevel2} />
		</View>
	);
});

interface IThumb {
	item: IShareAttachment;
	onPress(item: IShareAttachment): void;
	onRemove(item: IShareAttachment): void;
	accessibilityLabel?: string;
	accessibilityHint?: string;
	testID?: string;
	removeAccessibilityLabel?: string;
	removeAccessibilityHint?: string;
	removeTestID?: string;
	compact?: boolean;
}

interface IThumbs {
	attachments: IShareAttachment[];
	onPress(item: IShareAttachment): void;
	onRemove(item: IShareAttachment): void;
	style?: StyleProp<ViewStyle>;
	contentContainerStyle?: StyleProp<ViewStyle>;
	testID?: string;
	getAccessibilityLabel?: (item: IShareAttachment, index: number) => string | undefined;
	getAccessibilityHint?: (item: IShareAttachment, index: number) => string | undefined;
	getTestID?: (item: IShareAttachment, index: number) => string | undefined;
	getRemoveAccessibilityLabel?: (item: IShareAttachment, index: number) => string | undefined;
	getRemoveAccessibilityHint?: (item: IShareAttachment, index: number) => string | undefined;
	getRemoveTestID?: (item: IShareAttachment, index: number) => string | undefined;
	compact?: boolean;
}

const Thumb = ({
	item,
	onPress,
	onRemove,
	accessibilityLabel,
	accessibilityHint,
	testID,
	removeAccessibilityLabel,
	removeAccessibilityHint,
	removeTestID,
	compact
}: IThumb) => {
	const { colors } = useTheme();
	return (
		<Touch
			style={[styles.item, compact && compactStyles.item]}
			onPress={() => onPress(item)}
			activeOpacity={0.7}
			accessible
			accessibilityRole='button'
			accessibilityLabel={accessibilityLabel}
			accessibilityHint={accessibilityHint}
			testID={testID}>
			<>
				<ThumbContent path={item.path} mime={item.mime} compact={compact} />
				<RectButton
					hitSlop={BUTTON_HIT_SLOP}
					style={[
						styles.removeButton,
						compact && compactStyles.removeButton,
						{ backgroundColor: colors.fontDefault, borderColor: colors.surfaceHover }
					]}
					activeOpacity={1}
					rippleColor={colors.surfaceNeutral}
					onPress={() => onRemove(item)}
					accessibilityLabel={removeAccessibilityLabel}
					accessibilityHint={removeAccessibilityHint}
					testID={removeTestID}>
					<View style={[styles.removeView, compact && compactStyles.removeView, { borderColor: colors.surfaceHover }]}>
						<CustomIcon name='close' color={colors.surfaceRoom} size={compact ? 12 : 14} />
					</View>
				</RectButton>
				{!item?.canUpload ? (
					<CustomIcon name='warning' size={20} color={colors.buttonBackgroundDangerDefault} style={styles.dangerIcon} />
				) : null}
			</>
		</Touch>
	);
};

const Thumbs = ({
	attachments,
	onPress,
	onRemove,
	style,
	contentContainerStyle,
	testID,
	getAccessibilityLabel,
	getAccessibilityHint,
	getTestID,
	getRemoveAccessibilityLabel,
	getRemoveAccessibilityHint,
	getRemoveTestID,
	compact
}: IThumbs) => {
	if (!attachments?.length) {
		return null;
	}
	return (
		<FlatList
			horizontal
			data={attachments}
			keyExtractor={item => item.path}
			renderItem={({ item, index }) => (
				<Thumb
					item={item}
					onPress={onPress}
					onRemove={onRemove}
					accessibilityLabel={getAccessibilityLabel?.(item, index)}
					accessibilityHint={getAccessibilityHint?.(item, index)}
					testID={getTestID?.(item, index)}
					removeAccessibilityLabel={getRemoveAccessibilityLabel?.(item, index)}
					removeAccessibilityHint={getRemoveAccessibilityHint?.(item, index)}
					removeTestID={getRemoveTestID?.(item, index)}
					compact={compact}
				/>
			)}
			showsHorizontalScrollIndicator={false}
			style={[styles.list, compact && compactStyles.list, style]}
			contentContainerStyle={contentContainerStyle}
			testID={testID}
		/>
	);
};

export default Thumbs;
