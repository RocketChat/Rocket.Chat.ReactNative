import { useState } from 'react';

import { DRAW_DISTANCE, FIRST_PAINT_DRAW_DISTANCE } from '../constants';

export const useDrawDistance = () => {
	const [drawDistance, setDrawDistance] = useState(FIRST_PAINT_DRAW_DISTANCE);
	const widenAfterFirstPaint = () => setDrawDistance(DRAW_DISTANCE);
	return { drawDistance, widenAfterFirstPaint };
};
