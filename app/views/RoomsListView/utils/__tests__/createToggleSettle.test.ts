import { createToggleSettle } from '../createToggleSettle';

const SETTLE_MS = 500;
const ROW_HEIGHT = 100;
const VIEWPORT = { top: 0, bottom: 1000 };

const settleWithRowsPerFrame = (rowsPerFrame: number) => createToggleSettle({ settleMs: SETTLE_MS, rowsPerFrame });

const mountSubscribedRow = (settle: ReturnType<typeof createToggleSettle>, offset: number) => {
	const row = settle.mountRow(offset, ROW_HEIGHT);
	const onRelease = jest.fn();
	const unsubscribe = row.subscribe(onRelease);
	return { row, onRelease, unsubscribe };
};

const nextFrame = () => jest.advanceTimersToNextTimer();

describe('createToggleSettle', () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it('never holds a row before any toggle', () => {
		const settle = settleWithRowsPerFrame(1);

		expect(settle.mountRow(5000, ROW_HEIGHT).isHeld()).toBe(false);
	});

	it('holds only rows that mount more than half a screen outside the viewport captured at the toggle', () => {
		const settle = settleWithRowsPerFrame(1);
		settle.start(VIEWPORT);

		expect(settle.mountRow(500, ROW_HEIGHT).isHeld()).toBe(false);
		expect(settle.mountRow(1400, ROW_HEIGHT).isHeld()).toBe(false);
		expect(settle.mountRow(-550, ROW_HEIGHT).isHeld()).toBe(false);
		expect(settle.mountRow(1600, ROW_HEIGHT).isHeld()).toBe(true);
		expect(settle.mountRow(-700, ROW_HEIGHT).isHeld()).toBe(true);
	});

	it('reports a row on screen at the toggle only while settling and only when it overlaps the viewport', () => {
		const settle = settleWithRowsPerFrame(1);
		expect(settle.wasOnScreen(500, ROW_HEIGHT)).toBe(false);

		settle.start(VIEWPORT);
		expect(settle.wasOnScreen(500, ROW_HEIGHT)).toBe(true);
		expect(settle.wasOnScreen(950, ROW_HEIGHT)).toBe(true);
		expect(settle.wasOnScreen(1000, ROW_HEIGHT)).toBe(false);
		expect(settle.wasOnScreen(-ROW_HEIGHT, ROW_HEIGHT)).toBe(false);

		jest.advanceTimersByTime(SETTLE_MS);
		expect(settle.wasOnScreen(500, ROW_HEIGHT)).toBe(false);
	});

	it('treats every row as on screen when the toggle has no viewport', () => {
		const settle = settleWithRowsPerFrame(1);
		settle.start(undefined);

		expect(settle.wasOnScreen(5000, ROW_HEIGHT)).toBe(true);
	});

	it('holds nothing when the toggle has no viewport', () => {
		const settle = settleWithRowsPerFrame(1);
		settle.start(undefined);

		expect(settle.mountRow(5000, ROW_HEIGHT).isHeld()).toBe(false);
	});

	it('reports settling from the toggle until the settle time passes', () => {
		const settle = settleWithRowsPerFrame(1);
		const onSettlingChange = jest.fn();
		settle.subscribeSettling(onSettlingChange);

		settle.start(VIEWPORT);
		expect(settle.isSettling()).toBe(true);

		jest.advanceTimersByTime(SETTLE_MS);
		expect(settle.isSettling()).toBe(false);
		expect(onSettlingChange).toHaveBeenCalledTimes(2);
	});

	it('releases held rows nearest the viewport first, a few per frame', () => {
		const settle = settleWithRowsPerFrame(1);
		settle.start(VIEWPORT);
		const farthest = mountSubscribedRow(settle, 9000);
		const nearest = mountSubscribedRow(settle, 2000);
		const middle = mountSubscribedRow(settle, 5000);

		jest.advanceTimersByTime(SETTLE_MS);
		expect([nearest.row.isHeld(), middle.row.isHeld(), farthest.row.isHeld()]).toEqual([false, true, true]);
		expect(nearest.onRelease).toHaveBeenCalledTimes(1);

		nextFrame();
		expect([middle.row.isHeld(), farthest.row.isHeld()]).toEqual([false, true]);

		nextFrame();
		expect(farthest.row.isHeld()).toBe(false);
	});

	it('pauses the release when another toggle lands, then resumes when that one settles', () => {
		const settle = settleWithRowsPerFrame(1);
		settle.start(VIEWPORT);
		const first = mountSubscribedRow(settle, 2000);
		const second = mountSubscribedRow(settle, 3000);
		jest.advanceTimersByTime(SETTLE_MS);

		settle.start(VIEWPORT);
		jest.advanceTimersByTime(SETTLE_MS - 1);
		expect([first.row.isHeld(), second.row.isHeld()]).toEqual([false, true]);

		jest.advanceTimersByTime(1);
		expect(second.row.isHeld()).toBe(false);
	});

	it('keeps a released row shown when a later toggle mounts other rows', () => {
		const settle = settleWithRowsPerFrame(1);
		settle.start(VIEWPORT);
		const released = mountSubscribedRow(settle, 2000);
		jest.advanceTimersByTime(SETTLE_MS);

		settle.start(VIEWPORT);

		expect(released.row.isHeld()).toBe(false);
	});

	it('drops a row that unmounts while held', () => {
		const settle = settleWithRowsPerFrame(1);
		settle.start(VIEWPORT);
		const unmounted = mountSubscribedRow(settle, 2000);
		const kept = mountSubscribedRow(settle, 3000);
		unmounted.unsubscribe();

		jest.advanceTimersByTime(SETTLE_MS);

		expect(unmounted.onRelease).not.toHaveBeenCalled();
		expect(kept.row.isHeld()).toBe(false);
	});

	it('releases a held row right away when it subscribes after the toggle settled', () => {
		const settle = settleWithRowsPerFrame(1);
		settle.start(VIEWPORT);
		const row = settle.mountRow(2000, ROW_HEIGHT);
		jest.advanceTimersByTime(SETTLE_MS);

		const onRelease = jest.fn();
		row.subscribe(onRelease);

		expect(row.isHeld()).toBe(false);
		expect(onRelease).toHaveBeenCalledTimes(1);
	});
});
