import { applyMiddleware, createStore } from 'redux';

import { actionBuffer } from './actionBuffer';

const trivialReducer = (state = {}, _action: any) => state;

const makeStore = () => createStore(trivialReducer, applyMiddleware(actionBuffer()));

beforeEach(() => {
	(global as any).__reduxActions = undefined;
});

describe('actionBuffer middleware', () => {
	it('caps the buffer at 100 and drops the oldest entry (FIFO)', () => {
		const store = makeStore();
		for (let i = 0; i < 110; i++) {
			store.dispatch({ type: `ACTION_${i}` });
		}
		const buf: any[] = (global as any).__reduxActions;
		expect(buf.length).toBe(100);
		expect(buf[0].type).toBe('ACTION_10');
		expect(buf[99].type).toBe('ACTION_109');
	});
});
