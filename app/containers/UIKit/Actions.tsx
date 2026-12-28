import { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { BlockContext } from '@rocket.chat/ui-kit';

import Button from '../Button';
import I18n from '~/i18n';
import { type IActions, type IElement, type IParser } from './interfaces';

const styles = StyleSheet.create({
	hidden: {
		overflow: 'hidden',
		height: 0
	}
});

const ActionElement = ({
	element,
	blockId,
	appId,
	parser
}: {
	element: IElement;
	blockId?: string;
	appId?: string;
	parser: IParser;
}) => {
	'use no memo';

	return parser.renderActions({ blockId, appId, ...element }, BlockContext.ACTION);
};

export const Actions = ({ blockId, appId, elements, parser }: IActions) => {
	'use no memo';

	const [showMoreVisible, setShowMoreVisible] = useState(() => elements && elements.length > 5);

	const shouldShowMore = elements && elements.length > 5;
	const maxVisible = 5;

	if (!elements || !parser) {
		return null;
	}

	return (
		<>
			{elements.map((element, index) => {
				const isVisible = !showMoreVisible || index < maxVisible;
				return (
					<View key={`${element.type}-${element.actionId || index}`} style={!isVisible ? styles.hidden : undefined}>
						<ActionElement element={element} blockId={blockId} appId={appId} parser={parser} />
					</View>
				);
			})}
			{shouldShowMore && showMoreVisible && <Button title={I18n.t('Show_more')} onPress={() => setShowMoreVisible(false)} />}
		</>
	);
};
