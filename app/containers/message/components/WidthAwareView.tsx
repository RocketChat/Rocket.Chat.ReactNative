import { createContext, type ReactElement, useLayoutEffect, useRef, useState } from 'react';
import { type HostInstance, View, StyleSheet } from 'react-native';

export const WidthAwareContext = createContext(0);

const styles = StyleSheet.create({
	container: {
		flex: 1
	}
});

export const WidthAwareView = ({ children }: { children: ReactElement }) => {
	const containerRef = useRef<HostInstance>(null);
	const [width, setWidth] = useState(0);

	const updateWidth = (measuredWidth: number) => {
		if (measuredWidth) {
			setWidth(Math.floor(measuredWidth));
		}
	};

	useLayoutEffect(() => {
		updateWidth(containerRef.current?.getBoundingClientRect?.().width ?? 0);
	}, []);

	return (
		<View ref={containerRef} style={styles.container} onLayout={ev => updateWidth(ev.nativeEvent.layout.width)}>
			<WidthAwareContext.Provider value={width}>{children}</WidthAwareContext.Provider>
		</View>
	);
};
