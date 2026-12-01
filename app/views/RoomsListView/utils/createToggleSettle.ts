export interface IContentWindow {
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

const distanceOutside = (contentWindow: IContentWindow, offset: number, length: number) => {
	if (offset + length < contentWindow.top) {
		return contentWindow.top - (offset + length);
	}
	if (offset > contentWindow.bottom) {
		return offset - contentWindow.bottom;
	}
	return 0;
};

export const createToggleSettle = ({ settleMs, rowsPerFrame }: { settleMs: number; rowsPerFrame: number }) => {
	let isSettling = false;
	let contentWindow: IContentWindow | undefined;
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

	const start = (windowAtToggle: IContentWindow | undefined) => {
		clearTimeout(settleTimer);
		if (releaseFrame !== undefined) {
			cancelAnimationFrame(releaseFrame);
			releaseFrame = undefined;
		}
		contentWindow = windowAtToggle;
		isSettling = true;
		notifySettling();
		settleTimer = setTimeout(finish, settleMs);
	};

	const mountRow = (offset: number, length: number): ISettlingRow => {
		const distance = isSettling && contentWindow ? distanceOutside(contentWindow, offset, length) : 0;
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

	return {
		start,
		mountRow,
		subscribeSettling: (listener: () => void) => {
			settlingListeners.add(listener);
			return () => settlingListeners.delete(listener);
		},
		isSettling: () => isSettling
	};
};

export type TToggleSettle = ReturnType<typeof createToggleSettle>;
