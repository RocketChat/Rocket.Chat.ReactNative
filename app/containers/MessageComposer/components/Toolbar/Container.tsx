import { type ReactElement } from 'react';
import { View } from 'react-native';

export const Container = ({ children }: { children: (ReactElement | null)[] }): ReactElement => {
	return (
		<View
			style={{
				flexDirection: 'row',
				alignItems: 'center',
				paddingVertical: 12
			}}>
			{children}
		</View>
	);
};
