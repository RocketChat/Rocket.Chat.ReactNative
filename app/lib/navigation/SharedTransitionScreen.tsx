import { type ReactElement } from 'react';
import { SharedTransitionBoundary } from 'react-native-reanimated';
import { useIsFocused } from '@react-navigation/native';

const SharedTransitionScreen = ({ children }: { children: ReactElement }) => (
	<SharedTransitionBoundary isActive={useIsFocused()}>{children}</SharedTransitionBoundary>
);

export const sharedTransitionScreenLayout = ({ children }: { children: ReactElement }) => (
	<SharedTransitionScreen>{children}</SharedTransitionScreen>
);
