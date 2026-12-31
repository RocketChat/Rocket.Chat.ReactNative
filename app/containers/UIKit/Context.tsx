import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';
import { BlockContext } from '@rocket.chat/ui-kit';

import { type IContext } from './interfaces';

const styles = StyleSheet.create({
	container: {
		minHeight: 36,
		alignItems: 'center',
		flexDirection: 'row'
	}
});

export const Context = ({ elements, parser }: Pick<IContext, 'elements' | 'parser'>) => (
	<View style={styles.container}>
		{elements?.map((element, index) => (
			<Fragment key={(element as any).type ? `${(element as any).type}-${index}` : `context-${index}`}>
				{parser?.renderContext(element, BlockContext.CONTEXT)}
			</Fragment>
		))}
	</View>
);
