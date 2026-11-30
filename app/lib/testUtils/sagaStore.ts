import { configureStore, type Middleware } from '@reduxjs/toolkit';
import type { Store, UnknownAction } from 'redux';
import createSagaMiddleware from 'redux-saga';
import type { Saga, Task } from 'redux-saga';

import reducers from '~/reducers';
import { middlewareOptions } from '~/lib/store/middlewareOptions';
import { type IApplicationState } from '~/definitions/redux';

const MICROTASK_DRAIN_PASSES = 20;

export async function flushSagaMicrotasks(): Promise<void> {
	for (let i = 0; i < MICROTASK_DRAIN_PASSES; i += 1) {
		await Promise.resolve();
	}
}

const runningTasks: Task[] = [];

export function cancelSagaTasks(): void {
	runningTasks.splice(0).forEach(task => task.cancel());
}

export type PreloadedState = Partial<IApplicationState>;

export interface RecordingStore {
	store: Store;
	dispatchedActions: UnknownAction[];
}

export function createRecordingStore(rootSaga: Saga, preloadedState?: PreloadedState): RecordingStore {
	const dispatchedActions: UnknownAction[] = [];
	const sagaMiddleware = createSagaMiddleware();
	const recordDispatched: Middleware = () => next => action => {
		dispatchedActions.push(action as UnknownAction);
		return next(action);
	};
	const store = configureStore({
		reducer: reducers,
		preloadedState,
		middleware: getDefaultMiddleware => getDefaultMiddleware(middlewareOptions).prepend(recordDispatched).concat(sagaMiddleware)
	});
	const task: Task = sagaMiddleware.run(rootSaga);
	runningTasks.push(task);
	return { store, dispatchedActions };
}
