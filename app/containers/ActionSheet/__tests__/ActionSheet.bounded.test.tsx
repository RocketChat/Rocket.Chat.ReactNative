import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Text, View } from 'react-native';

import { ActionSheetProvider, forceHideActionSheetRef, hideActionSheetRef, showActionSheetRef } from '../Provider';

// Bounded exhaustive check of the ActionSheet show/hide rules: every operation sequence up to
// BMC_DEPTH runs against the real ActionSheet and is compared step by step with a reference model.
// Depth 6 needs a larger heap: BMC_DEPTH=6 NODE_OPTIONS=--max-old-space-size=10240 pnpm test <this file>

const DEPTH = Number(process.env.BMC_DEPTH ?? 5);

type TNative = { presentPending: number; dismissPending: boolean; open: boolean };

const native: TNative = { presentPending: 0, dismissPending: false, open: false };
const counts = { present: 0, dismiss: 0, dismissWhileClosed: 0 };
const sheetProps: { current: { onDidPresent: () => void; onDidDismiss: () => void } | null } = { current: null };

const mockPresent = jest.fn((): Promise<void> => {
	counts.present += 1;
	native.presentPending += 1;
	native.open = true;
	return Promise.resolve();
});
const mockDismiss = jest.fn((): Promise<void> => {
	counts.dismiss += 1;
	if (!native.open) counts.dismissWhileClosed += 1;
	native.dismissPending = true;
	return Promise.resolve();
});

jest.mock('@lodev09/react-native-true-sheet', () => {
	const { forwardRef, useImperativeHandle } = require('react');
	const { View: MockView } = require('react-native');
	const MockTrueSheet = forwardRef((props: any, ref: unknown) => {
		useImperativeHandle(ref, () => ({ present: mockPresent, dismiss: mockDismiss }));
		sheetProps.current = props;
		return <MockView>{props.children}</MockView>;
	});
	MockTrueSheet.displayName = 'TrueSheet';
	return { __esModule: true, TrueSheet: MockTrueSheet };
});

type TOp = 'showA' | 'show' | 'hide' | 'hideA' | 'hideB' | 'forceHide' | 'finishPresent' | 'finishDismiss' | 'runTimers';
const ALWAYS: TOp[] = ['showA', 'show', 'hide', 'hideA', 'hideB', 'forceHide'];

type TReq = { id?: string; label: string };
type TPhase = 'idle' | 'presenting' | 'presented' | 'dismissing';
type TModel = { phase: TPhase; shown: TReq | null; queued: TReq | null; timer: boolean; present: number; dismiss: number };

// Reference model, written from the rules:
// P1 a sheet with id A stays shown or queued on hide() or hide('B');
// P2 hide('A') and forceHide() start its dismissal, or drop it when queued;
// P3 sheets without an id are closed or dropped by every kind of hide.
const modelPresent = (m: TModel, r: TReq) => {
	m.shown = r;
	m.queued = null;
	m.phase = 'presenting';
	m.present += 1;
};

const modelShow = (m: TModel, r: TReq) => {
	m.timer = false;
	if (m.phase === 'idle') return modelPresent(m, r);
	if (m.phase === 'dismissing') {
		m.queued = r;
		return;
	}
	m.shown = r;
	m.queued = null;
};

const modelHide = (m: TModel, target: { force: true } | { id?: string }) => {
	const sheet = m.queued ?? (m.phase === 'idle' ? null : m.shown);
	if (!sheet) return;
	const matches = 'force' in target || !sheet.id || sheet.id === target.id;
	if (!matches) return;
	m.queued = null;
	m.timer = false;
	if (m.phase === 'presenting' || m.phase === 'presented') {
		m.phase = 'dismissing';
		m.dismiss += 1;
	}
};

const modelDidPresent = (m: TModel) => {
	if (m.phase === 'presenting') {
		m.phase = 'presented';
		return;
	}
	m.dismiss += 1;
};

const modelDidDismiss = (m: TModel) => {
	m.phase = 'idle';
	if (m.queued) m.timer = true;
};

const modelRunTimers = (m: TModel) => {
	if (!m.timer) return;
	m.timer = false;
	if (m.queued && m.phase !== 'dismissing') modelPresent(m, m.queued);
};

const enabledOps = (): TOp[] => {
	const ops = [...ALWAYS];
	if (native.presentPending > 0) ops.push('finishPresent');
	if (native.dismissPending) ops.push('finishDismiss');
	if (jest.getTimerCount() > 0) ops.push('runTimers');
	return ops;
};

type TFailure = { property: string; trace: TOp[]; expected: string; actual: string };

const runSequence = (choose: (step: number, ops: TOp[]) => TOp, depth: number): { trace: TOp[]; failure?: TFailure } => {
	native.presentPending = 0;
	native.dismissPending = false;
	native.open = false;
	counts.present = 0;
	counts.dismiss = 0;
	counts.dismissWhileClosed = 0;
	const m: TModel = { phase: 'idle', shown: null, queued: null, timer: false, present: 0, dismiss: 0 };
	let n = 0;
	let latest: string | undefined;
	const trace: TOp[] = [];
	let view: ReactTestRenderer;
	act(() => {
		view = create(
			<ActionSheetProvider>
				<View />
			</ActionSheetProvider>
		);
	});
	const label = () =>
		view.root.findAll(node => node.type === Text && node.props.testID === 'bmc-content')[0]?.props.children as string | undefined;
	const describeReal = () =>
		`present=${counts.present} dismiss=${counts.dismiss} content=${label()} timers=${jest.getTimerCount()} native=${JSON.stringify(native)}`;
	const describeModel = () =>
		`present=${m.present} dismiss=${m.dismiss} content=${m.shown?.label} timers=${m.timer ? 1 : 0} phase=${m.phase} queued=${
			m.queued?.label
		}`;
	try {
		for (let step = 0; step < depth; step += 1) {
			const op = choose(step, enabledOps());
			trace.push(op);
			const before = { model: { ...m }, dismiss: counts.dismiss, label: label() };
			const sheet = m.queued ?? (m.phase === 'idle' ? null : m.shown);
			const req = (id?: string): TReq => {
				n += 1;
				latest = `s${n}${id ? `:${id}` : ''}`;
				return { id, label: latest };
			};
			const opts = (r: TReq) => ({ id: r.id, children: <Text testID='bmc-content'>{r.label}</Text> });
			switch (op) {
				case 'showA': {
					const r = req('A');
					act(() => showActionSheetRef(opts(r)));
					modelShow(m, r);
					break;
				}
				case 'show': {
					const r = req();
					act(() => showActionSheetRef(opts(r)));
					modelShow(m, r);
					break;
				}
				case 'hide':
					act(() => hideActionSheetRef());
					modelHide(m, {});
					break;
				case 'hideA':
					act(() => hideActionSheetRef('A'));
					modelHide(m, { id: 'A' });
					break;
				case 'hideB':
					act(() => hideActionSheetRef('B'));
					modelHide(m, { id: 'B' });
					break;
				case 'forceHide':
					act(() => forceHideActionSheetRef());
					modelHide(m, { force: true });
					break;
				case 'finishPresent':
					native.presentPending -= 1;
					native.open = true;
					act(() => sheetProps.current!.onDidPresent());
					modelDidPresent(m);
					break;
				case 'finishDismiss':
					native.dismissPending = false;
					native.open = false;
					act(() => sheetProps.current!.onDidDismiss());
					modelDidDismiss(m);
					break;
				case 'runTimers':
					act(() => jest.runOnlyPendingTimers());
					modelRunTimers(m);
					break;
			}
			const fail = (property: string, expected: string, actual: string) => ({
				trace: [...trace],
				failure: { property, trace: [...trace], expected, actual }
			});

			// P1-P3, judged on what the real sheet did.
			if (op === 'hide' || op === 'hideA' || op === 'hideB' || op === 'forceHide') {
				const dismissed = counts.dismiss > before.dismiss;
				const openBefore = before.model.phase === 'presenting' || before.model.phase === 'presented';
				const protectedSheet = sheet?.id === 'A' && (op === 'hide' || op === 'hideB');
				if (sheet && protectedSheet) {
					if (dismissed) return fail('P1', `sheet ${sheet.label} stays (no dismiss)`, describeReal());
					if (sheet === before.model.queued && before.model.timer && jest.getTimerCount() === 0)
						return fail('P1', `queued ${sheet.label} stays queued`, describeReal());
				} else if (sheet && (sheet.id === 'A' || !sheet.id)) {
					const name = sheet.id ? 'P2' : 'P3';
					if (sheet === before.model.queued && jest.getTimerCount() > 0)
						return fail(name, `queued ${sheet.label} dropped (no pending presentation)`, describeReal());
					if (sheet !== before.model.queued && openBefore && !dismissed)
						return fail(name, `dismiss of ${sheet.label} starts`, describeReal());
				}
			}
			if (counts.dismissWhileClosed > 0) return fail('dismiss-while-closed', 'no dismiss while nothing is open', describeReal());
			const now = label();
			if (now !== before.label && now !== latest) return fail('latest-content', `content ${latest}`, describeReal());
			if (
				counts.present !== m.present ||
				counts.dismiss !== m.dismiss ||
				now !== m.shown?.label ||
				jest.getTimerCount() !== (m.timer ? 1 : 0)
			)
				return fail('model', describeModel(), describeReal());
		}
		return { trace };
	} finally {
		act(() => view.unmount());
		jest.clearAllTimers();
	}
};

const explore = (first: TOp) => {
	const choices: { index: number; size: number }[] = [];
	const firstFailure = new Map<string, TFailure>();
	let cases = 0;
	let more = true;
	while (more) {
		mockPresent.mockClear();
		mockDismiss.mockClear();
		const { failure } = runSequence((step, ops) => {
			if (step === 0) return first;
			const i = step - 1;
			if (i === choices.length) choices.push({ index: 0, size: ops.length });
			choices[i].size = ops.length;
			return ops[choices[i].index];
		}, DEPTH);
		cases += 1;
		if (failure) {
			choices.length = Math.max(0, failure.trace.length - 1);
			const known = firstFailure.get(failure.property);
			if (!known || failure.trace.length < known.trace.length) firstFailure.set(failure.property, failure);
		}
		while (choices.length && choices[choices.length - 1].index + 1 >= choices[choices.length - 1].size) choices.pop();
		if (!choices.length) more = false;
		else choices[choices.length - 1].index += 1;
	}
	return { cases, failures: [...firstFailure.values()] };
};

describe(`ActionSheet bounded model check, every sequence up to ${DEPTH} operations`, () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it.each(ALWAYS)('starting with %s holds the hide rules', first => {
		const { cases, failures } = explore(first);
		// eslint-disable-next-line no-console
		console.log(`bmc depth=${DEPTH} first=${first} cases=${cases}`);
		expect(failures).toEqual([]);
	});
});
