import { useEffect, useState } from 'react';

import { TOGGLE_SETTLE_MS } from './useSectionToggleAnimation';

export const IDLE_LIST_FILL = { maxToRenderPerBatch: 10, updateCellsBatchingPeriod: 50 };
export const TOGGLE_LIST_FILL = { maxToRenderPerBatch: 1, updateCellsBatchingPeriod: TOGGLE_SETTLE_MS };

export const useListFillAfterToggle = (collapsedGroups: ReadonlySet<string>) => {
	const [toggle, setToggle] = useState({ collapsedGroups, isSettling: false });

	if (toggle.collapsedGroups !== collapsedGroups) {
		setToggle({ collapsedGroups, isSettling: true });
	}

	useEffect(() => {
		if (!toggle.isSettling) {
			return;
		}
		const settle = setTimeout(() => setToggle(current => ({ ...current, isSettling: false })), TOGGLE_SETTLE_MS);
		return () => clearTimeout(settle);
	}, [toggle]);

	return {
		isSettling: toggle.isSettling,
		listFill: toggle.isSettling ? TOGGLE_LIST_FILL : IDLE_LIST_FILL
	};
};
