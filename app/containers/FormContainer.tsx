import { type ReactElement } from 'react';
import { type ScrollViewProps, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import sharedStyles from '../views/Styles';
import scrollPersistTaps from '../lib/methods/helpers/scrollPersistTaps';
import { useTheme } from '../theme';
import AppVersion from './AppVersion';
import { isTablet } from '../lib/methods/helpers/deviceInfo';
import SafeAreaView from './SafeAreaView';
import { screenBackgroundColor } from '~/lib/methods/helpers/screenBackgroundColor';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';
import { useNativeHeaderContentFill } from '~/lib/hooks/useNativeHeaderContentFill';

interface IFormContainer extends ScrollViewProps {
	testID: string;
	children: ReactElement | ReactElement[] | null;
	showAppVersion?: boolean;
}

const styles = StyleSheet.create({
	scrollView: {
		flexGrow: 1
	}
});

export const FormContainerInner = ({
	children,
	accessibilityLabel
}: {
	children: (ReactElement | null)[];
	accessibilityLabel?: string;
}): ReactElement => (
	<View accessibilityLabel={accessibilityLabel} style={[sharedStyles.container, isTablet && sharedStyles.tabletScreenContent]}>
		{children}
	</View>
);

const FormContainer = ({ children, testID, showAppVersion = true, ...props }: IFormContainer): ReactElement => {
	const { colors } = useTheme();
	const { minHeight, bottomPadding, onLayout } = useNativeHeaderContentFill(24);
	const backgroundColor = screenBackgroundColor(colors, 'surfaceRoom');

	return (
		<KeyboardAwareScrollView
			style={[sharedStyles.container, { backgroundColor }]}
			contentContainerStyle={[
				sharedStyles.containerScrollView,
				minHeight ? { minHeight } : styles.scrollView,
				{ paddingBottom: bottomPadding }
			]}
			onLayout={onLayout}
			bottomOffset={20}
			contentInsetAdjustmentBehavior={nativeHeaderContentInset}
			{...scrollPersistTaps}
			{...props}>
			<SafeAreaView testID={testID} style={{ backgroundColor }}>
				{children}
				<>{showAppVersion && <AppVersion />}</>
			</SafeAreaView>
		</KeyboardAwareScrollView>
	);
};

export default FormContainer;
