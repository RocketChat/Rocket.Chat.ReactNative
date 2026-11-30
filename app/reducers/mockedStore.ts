import { configureStore } from '@reduxjs/toolkit';
import createSagaMiddleware from 'redux-saga';

import reducers from '.';

export const createMockedStore = () =>
	configureStore({
		reducer: reducers,
		middleware: getDefaultMiddleware => getDefaultMiddleware({ thunk: false }).concat(createSagaMiddleware())
	});

export const mockedStore = createMockedStore();
