import { createContext, type ReactElement, useState } from 'react';
import { View, StyleSheet } from 'react-native';

export const WidthAwareContext = createContext(0);

let lastMeasuredWidth = 0;

const styles = StyleSheet.create({
	container: {
		flex: 1
	}
});

export const WidthAwareView = ({ children }: { children: ReactElement }) => {
	const [width, setWidth] = useState(lastMeasuredWidth);

	return (
		<View
			style={styles.container}
			onLayout={ev => {
				if (ev.nativeEvent.layout.width) {
					lastMeasuredWidth = Math.floor(ev.nativeEvent.layout.width);
					setWidth(lastMeasuredWidth);
				}
			}}>
			<WidthAwareContext.Provider value={width}>{children}</WidthAwareContext.Provider>
		</View>
	);
};
