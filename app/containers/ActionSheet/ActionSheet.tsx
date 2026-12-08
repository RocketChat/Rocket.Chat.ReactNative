import { useBackHandler, useKeyboard } from '@react-native-community/hooks';
import * as Haptics from 'expo-haptics';
import {
	type ComponentRef,
	forwardRef,
	isValidElement,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
	memo,
	type ReactElement
} from 'react';
import {
	AccessibilityInfo,
	findNodeHandle,
	Keyboard,
	type LayoutChangeEvent,
	useWindowDimensions,
	type View
} from 'react-native';
import { TrueSheet } from '@lodev09/react-native-true-sheet';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '~/theme';
import { isAndroid, isIOS } from '~/lib/methods/helpers/deviceInfo';
import { Handle } from './Handle';
import { type TActionSheetOptions } from './Provider';
import BottomSheetContent from './BottomSheetContent';
import {
	HANDLE_HEIGHT,
	getKeyboardAwareHeights,
	getSheetContentPaddingBottom,
	useActionSheetDetents
} from './useActionSheetDetents';
import { useActionSheetItemHeight } from './useActionSheetItemHeight';
import styles from './styles';

export const ACTION_SHEET_ANIMATION_DURATION = 250;

const ActionSheet = memo(
	forwardRef(({ children }: { children: ReactElement }, ref) => {
		const { colors } = useTheme();
		const { height: windowHeight, width: windowWidth } = useWindowDimensions();
		const sheetRef = useRef<TrueSheet>(null);
		const handleRef = useRef<ComponentRef<typeof View>>(null);
		const [data, setData] = useState<TActionSheetOptions>({} as TActionSheetOptions);
		const [isVisible, setIsVisible] = useState(false);
		const [contentHeight, setContentHeight] = useState(0);
		const { bottom, top } = useSafeAreaInsets();
		const { keyboardShown, keyboardHeight } = useKeyboard();
		const onCloseSnapshotRef = useRef<TActionSheetOptions['onClose']>(undefined);
		const dismissedOnCloseRef = useRef<TActionSheetOptions['onClose']>(undefined);
		const shownIdRef = useRef<TActionSheetOptions['id']>(undefined);

		const itemHeight = useActionSheetItemHeight();

		const phaseRef = useRef<'idle' | 'presenting' | 'presented' | 'dismissing'>('idle');
		const desiredOptionsRef = useRef<TActionSheetOptions | null>(null);
		const pendingPresentTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

		useEffect(() => () => clearTimeout(pendingPresentTimeoutRef.current), []);

		const dismissSheet = () => sheetRef.current?.dismiss().catch(() => {});

		const hide = () => {
			desiredOptionsRef.current = null;
			clearTimeout(pendingPresentTimeoutRef.current);
			const phase = phaseRef.current;
			if (phase === 'idle' || phase === 'dismissing') return;
			phaseRef.current = 'dismissing';
			dismissSheet();
			Keyboard.dismiss();
			Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
		};

		const hideById = (id?: string) => {
			const sheetId = desiredOptionsRef.current ? desiredOptionsRef.current.id : shownIdRef.current;
			if (sheetId && sheetId !== id) return;
			hide();
		};

		useEffect(() => {
			if (isVisible) return;
			const dismissedOnClose = dismissedOnCloseRef.current;
			dismissedOnCloseRef.current = undefined;
			dismissedOnClose?.();
		}, [isVisible]);

		// Keep contentHeight to avoid flickering on next show
		const onDidDismiss = () => {
			phaseRef.current = 'idle';
			shownIdRef.current = undefined;
			dismissedOnCloseRef.current = onCloseSnapshotRef.current;
			onCloseSnapshotRef.current = undefined;
			setIsVisible(false);
			if (desiredOptionsRef.current && phaseRef.current === 'idle') {
				pendingPresentTimeoutRef.current = setTimeout(presentDesiredSheet);
			}
		};

		const presentDesiredSheet = () => {
			const options = desiredOptionsRef.current;
			if (!options || phaseRef.current === 'dismissing') return;
			desiredOptionsRef.current = null;
			setData(options);
			shownIdRef.current = options.id;
			onCloseSnapshotRef.current = options.onClose;
			if (phaseRef.current !== 'idle') return;
			phaseRef.current = 'presenting';
			setIsVisible(true);
			Keyboard.dismiss();
			Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
			sheetRef.current?.present().catch(onDidDismiss);
		};

		const show = (options: TActionSheetOptions) => {
			clearTimeout(pendingPresentTimeoutRef.current);
			desiredOptionsRef.current = options;
			presentDesiredSheet();
		};

		useBackHandler(() => {
			if (isVisible) {
				hide();
			}
			return isVisible;
		});

		useImperativeHandle(ref, () => ({
			showActionSheet: show,
			hideActionSheet: hideById,
			forceHideActionSheet: hide
		}));

		const focusHandle = () => {
			const node = findNodeHandle(handleRef.current);
			if (node) AccessibilityInfo.setAccessibilityFocus(node);
		};

		const onDidPresent = () => {
			if (phaseRef.current !== 'presenting') {
				dismissSheet();
				return;
			}
			phaseRef.current = 'presented';
			// On Android the bottom sheet is hosted in a separate window; TalkBack
			// needs a moment after the present animation before it can target nodes
			// inside it, so defer the focus call slightly.
			if (isAndroid) {
				setTimeout(focusHandle, 300);
				return;
			}
			focusHandle();
		};

		const renderHeader = () => (
			<GestureHandlerRootView style={{ flex: 0 }}>
				<Handle ref={handleRef} onPress={hide} />
				{isValidElement(data?.customHeader) ? data.customHeader : null}
			</GestureHandlerRootView>
		);

		const isPortrait = windowHeight > windowWidth;
		const effectiveSnaps = (isPortrait ? data?.portraitSnaps : data?.landscapeSnaps) || data?.snaps;

		const { detents, maxHeight, scrollEnabled } = useActionSheetDetents({
			windowHeight,
			itemHeight,
			optionsLength: data?.options?.length || 0,
			snaps: effectiveSnaps,
			headerHeight: data?.headerHeight,
			hasCancel: data?.hasCancel,
			contentHeight
		});

		const { sheetMaxHeight, contentMaxHeight } = getKeyboardAwareHeights({
			maxHeight,
			windowHeight,
			topInset: top,
			keyboardHeight,
			keyboardShown,
			hugContent: data.hugContent
		});

		const hasOptions = !!data?.options?.length;
		const hasSnaps = !!effectiveSnaps?.length;
		const disableContentPanning = data?.enableContentPanningGesture === false;
		const isScrollable = hasOptions || (hasSnaps && !disableContentPanning);
		const contentScrollEnabled = hasOptions ? scrollEnabled : isScrollable;

		const handleContentLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
			const padding = getSheetContentPaddingBottom({
				bottom,
				fullContainer: data.fullContainer,
				hugContent: data.hugContent,
				scrollEnabled: contentScrollEnabled
			});
			setContentHeight(Math.max(0, layout.height - padding));
		};

		const contentMinHeight =
			data.fullContainer && effectiveSnaps?.length
				? (() => {
						const snap = effectiveSnaps[0];
						const fraction = typeof snap === 'number' ? Math.min(1, Math.max(0.1, snap)) : (parseFloat(String(snap)) || 50) / 100;
						return Math.max(0, windowHeight * fraction - HANDLE_HEIGHT);
					})()
				: undefined;

		return (
			<>
				{children}
				<TrueSheet
					ref={sheetRef}
					detents={detents}
					maxHeight={sheetMaxHeight}
					backgroundColor={colors.surfaceLight}
					cornerRadius={16}
					dimmed
					grabber={false}
					draggable={!disableContentPanning}
					header={renderHeader()}
					scrollable={isScrollable}
					style={styles.container}
					onDidPresent={onDidPresent}
					onDidDismiss={onDidDismiss}>
					<GestureHandlerRootView style={styles.contentContainer}>
						<BottomSheetContent
							options={data?.options}
							hide={hide}
							hasCancel={data?.hasCancel}
							onLayout={handleContentLayout}
							fullContainer={data.fullContainer}
							hugContent={data.hugContent}
							contentMaxHeight={contentMaxHeight}
							contentMinHeight={isIOS ? contentMinHeight : undefined}
							scrollEnabled={contentScrollEnabled}>
							{data?.children}
						</BottomSheetContent>
					</GestureHandlerRootView>
				</TrueSheet>
			</>
		);
	})
);

export default ActionSheet;
