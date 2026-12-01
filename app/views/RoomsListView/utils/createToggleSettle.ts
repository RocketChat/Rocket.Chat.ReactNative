export interface IViewport {
	top: number;
	bottom: number;
}

export interface ISettlingRow {
	subscribe: (onRelease: () => void) => () => void;
	isHeld: () => boolean;
}

interface IHeldRow {
	distance: number;
	release: () => void;
}

const NEVER_HELD: ISettlingRow = { subscribe: () => () => {}, isHeld: () => false };

const distanceOutside = ({ top, bottom }: IViewport, offset: number, length: number) => {
	if (offset + length < top) {
		return top - (offset + length);
	}
	if (offset > bottom) {
		return offset - bottom;
	}
	return 0;
};

const distanceOutsideShownRows = (viewport: IViewport, offset: number, length: number) => {
	const halfScreen = (viewport.bottom - viewport.top) / 2;
	return distanceOutside({ top: viewport.top - halfScreen, bottom: viewport.bottom + halfScreen }, offset, length);
};

export const createToggleSettle = ({ settleMs, rowsPerFrame }: { settleMs: number; rowsPerFrame: number }) => {
	let isSettling = false;
	let viewport: IViewport | undefined;
	let settleTimer: ReturnType<typeof setTimeout> | undefined;
	let releaseFrame: number | undefined;
	const heldRows = new Set<IHeldRow>();
	const settlingListeners = new Set<() => void>();

	const notifySettling = () => settlingListeners.forEach(listener => listener());

	const releaseNearestRows = () => {
		releaseFrame = undefined;
		const nearest = [...heldRows].sort((first, second) => first.distance - second.distance).slice(0, rowsPerFrame);
		nearest.forEach(row => row.release());
		if (heldRows.size) {
			releaseFrame = requestAnimationFrame(releaseNearestRows);
		}
	};

	const finish = () => {
		settleTimer = undefined;
		isSettling = false;
		notifySettling();
		releaseNearestRows();
	};

	const start = (viewportAtToggle: IViewport | undefined) => {
		clearTimeout(settleTimer);
		if (releaseFrame !== undefined) {
			cancelAnimationFrame(releaseFrame);
			releaseFrame = undefined;
		}
		viewport = viewportAtToggle;
		isSettling = true;
		notifySettling();
		settleTimer = setTimeout(finish, settleMs);
	};

	const mountRow = (offset: number, length: number): ISettlingRow => {
		const distance = isSettling && viewport ? distanceOutsideShownRows(viewport, offset, length) : 0;
		if (!distance) {
			return NEVER_HELD;
		}
		let isHeld = true;
		let notifyRow = () => {};
		const row: IHeldRow = {
			distance,
			release: () => {
				isHeld = false;
				heldRows.delete(row);
				notifyRow();
			}
		};
		return {
			subscribe: onRelease => {
				notifyRow = onRelease;
				if (!isHeld) {
					return () => {};
				}
				heldRows.add(row);
				if (!isSettling) {
					row.release();
				}
				return () => heldRows.delete(row);
			},
			isHeld: () => isHeld
		};
	};

	const wasOnScreen = (offset: number, length: number) =>
		isSettling && (!viewport || (offset < viewport.bottom && offset + length > viewport.top));

	return {
		start,
		mountRow,
		wasOnScreen,
		subscribeSettling: (listener: () => void) => {
			settlingListeners.add(listener);
			return () => settlingListeners.delete(listener);
		},
		isSettling: () => isSettling
	};
};

export type TToggleSettle = ReturnType<typeof createToggleSettle>;
