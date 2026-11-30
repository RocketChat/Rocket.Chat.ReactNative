import { configureStore } from '@reduxjs/toolkit';
import createSagaMiddleware from 'redux-saga';

import { middlewareOptions } from '~/lib/store/middlewareOptions';
import reducers from '.';

export const createMockedStore = () =>
	configureStore({
		reducer: reducers,
		middleware: getDefaultMiddleware => getDefaultMiddleware(middlewareOptions).concat(createSagaMiddleware())
	});

export const mockedStore = createMockedStore();
