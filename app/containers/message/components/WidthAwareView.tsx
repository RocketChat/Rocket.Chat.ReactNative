import { createContext, type ReactElement, useState } from 'react';
import { styled, View } from '@tamagui/core';

export const WidthAwareContext = createContext(0);

const WidthAwareContainer = styled(View, {
	flex: 1
});

export const WidthAwareView = ({ children }: { children: ReactElement }) => {
	const [width, setWidth] = useState(0);

	return (
		<WidthAwareContainer
			onLayout={ev => {
				if (ev.nativeEvent.layout.width) {
					setWidth(Math.floor(ev.nativeEvent.layout.width));
				}
			}}>
			<WidthAwareContext.Provider value={width}>{children}</WidthAwareContext.Provider>
		</WidthAwareContainer>
	);
};
