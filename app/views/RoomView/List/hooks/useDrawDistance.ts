import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';

import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import { type IRoomViewProps } from '~/views/RoomView/definitions';
import { DRAW_DISTANCE, FIRST_PAINT_DRAW_DISTANCE } from '../constants';

const OPEN_TRANSITION_FALLBACK_MS = 500;

export const useDrawDistance = (onScrollBeginDrag: () => void) => {
	const navigation = useNavigation<IRoomViewProps['navigation']>();
	const [drawDistance, setDrawDistance] = useState(FIRST_PAINT_DRAW_DISTANCE);
	const waitingForTransition = useRef(isIOS);
	const loaded = useRef(false);

	const widen = useCallback(() => setDrawDistance(DRAW_DISTANCE), []);
	const widenAfterFirstPaint = useCallback(() => {
		loaded.current = true;
		if (isIOS && !waitingForTransition.current) {
			widen();
		}
	}, [widen]);

	useLayoutEffect(() => {
		if (!isIOS || drawDistance === DRAW_DISTANCE) {
			return;
		}
		const finishOpening = () => {
			waitingForTransition.current = false;
			if (loaded.current) {
				widen();
			}
		};
		const unsubscribe = navigation.addListener('transitionEnd', ({ data }) => {
			if (!data.closing) {
				finishOpening();
			}
		});
		const fallback = setTimeout(finishOpening, OPEN_TRANSITION_FALLBACK_MS);
		return () => {
			clearTimeout(fallback);
			unsubscribe();
		};
	}, [drawDistance, navigation, widen]);

	const beginDrag = useCallback(() => {
		onScrollBeginDrag();
		if (drawDistance === FIRST_PAINT_DRAW_DISTANCE) {
			widen();
		}
	}, [drawDistance, onScrollBeginDrag, widen]);

	return { drawDistance, widenAfterFirstPaint, beginDrag };
};
