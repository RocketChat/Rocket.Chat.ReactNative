import { configureStore } from '@reduxjs/toolkit';
import createSagaMiddleware from 'redux-saga';

import reducers from '~/reducers';
import sagas from '~/sagas';
import applyAppStateMiddleware from './appStateMiddleware';
import applyInternetStateMiddleware from './internetStateMiddleware';

const sagaMiddleware = createSagaMiddleware();

const store = configureStore({
	reducer: reducers,
	middleware: getDefaultMiddleware => {
		const middleware = getDefaultMiddleware({ thunk: false }).concat(sagaMiddleware);
		if (__DEV__) {
			const { actionBuffer } = require('./actionBuffer');
			return middleware.concat(actionBuffer());
		}
		return middleware;
	},
	enhancers: getDefaultEnhancers => getDefaultEnhancers().prepend(applyAppStateMiddleware(), applyInternetStateMiddleware())
});
sagaMiddleware.run(sagas);

if (__DEV__) {
	(global as any).reduxStore = store;
}

export type AppDispatch = typeof store.dispatch;

export default store;
