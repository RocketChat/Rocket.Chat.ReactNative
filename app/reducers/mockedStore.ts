import { configureStore } from '@reduxjs/toolkit';

import { middlewareOptions } from '~/lib/store/middlewareOptions';
import reducers from '.';

export const createMockedStore = () =>
	configureStore({
		reducer: reducers,
		middleware: getDefaultMiddleware => getDefaultMiddleware(middlewareOptions)
	});

export const mockedStore = createMockedStore();
