import type { Preview } from '@storybook/react';
import { Provider } from 'react-redux';
import { TamaguiProvider } from '@tamagui/core';

import { selectServerRequest } from '../app/actions/server';
import { mockedStore as store } from '../app/reducers/mockedStore';
import { setUser } from '../app/actions/login';
import { initStore } from '../app/lib/store/auxStore';
import { tamaguiConfig } from '../app/theme/tamagui/config';

initStore(store);

const baseUrl = 'https://open.rocket.chat';
store.dispatch(selectServerRequest(baseUrl, '7.0.0'));
store.dispatch(setUser({ id: 'abc', username: 'rocket.cat', name: 'Rocket Cat' }));

const preview: Preview = {
	decorators: [
		Story => (
			<Provider store={store}>
				<TamaguiProvider config={tamaguiConfig} defaultTheme='light'>
					<Story />
				</TamaguiProvider>
			</Provider>
		)
	]
};

export default preview;
