import { useState, useSyncExternalStore } from 'react';

import { createToggleSettle } from '../utils/createToggleSettle';
import { TOGGLE_SETTLE_MS } from './useSectionToggleAnimation';

export const IDLE_LIST_FILL = { maxToRenderPerBatch: 10, updateCellsBatchingPeriod: 50 };
export const TOGGLE_LIST_FILL = { maxToRenderPerBatch: 1, updateCellsBatchingPeriod: TOGGLE_SETTLE_MS };
export const ROWS_RELEASED_PER_FRAME = 2;

export const useListFillAfterToggle = () => {
	const [settle] = useState(() => createToggleSettle({ settleMs: TOGGLE_SETTLE_MS, rowsPerFrame: ROWS_RELEASED_PER_FRAME }));
	const isSettling = useSyncExternalStore(settle.subscribeSettling, settle.isSettling);

	return {
		settle,
		listFill: isSettling ? TOGGLE_LIST_FILL : IDLE_LIST_FILL
	};
};
