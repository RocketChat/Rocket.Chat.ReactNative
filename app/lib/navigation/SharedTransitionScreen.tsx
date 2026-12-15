import { type ReactNode } from 'react';
import { SharedTransitionBoundary } from 'react-native-reanimated';
import { useIsFocused } from '@react-navigation/native';

const SharedTransitionScreen = ({ children }: { children: ReactNode }) => {
	const isFocused = useIsFocused();
	return <SharedTransitionBoundary isActive={isFocused}>{children}</SharedTransitionBoundary>;
};

export const sharedTransitionScreenLayout = ({ children }: { children: ReactNode }) => (
	<SharedTransitionScreen>{children}</SharedTransitionScreen>
);
