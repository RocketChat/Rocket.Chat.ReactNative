import { type ReactNode } from 'react';
import { Provider } from 'react-redux';

import { createMockedStore } from '~/reducers/mockedStore';
import { updateSettings } from '~/actions/settings';
import { selectServerSuccess } from '~/actions/server';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { MessageRoomProvider } from '~/containers/message/stores/MessageRoomStore';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import { Location as LocationLeaf } from '../Location';

const makeStore = (apiKey: string) => {
	const store = createMockedStore();
	store.dispatch(selectServerSuccess({ server: 'https://open.rocket.chat', version: '', name: '' }));
	store.dispatch(updateSettings('MapView_Enabled', true));
	store.dispatch(updateSettings('MapView_GMapsAPIKey', apiKey));
	return store;
};

const makeItem = (location: unknown) =>
	({
		id: 'msg-id',
		msg: '',
		u: { _id: 'author-id', username: 'rocket.cat' },
		autoTranslate: false,
		location
	}) as unknown as TAnyMessageModel;

const StoryWrapper = ({ apiKey, location, children }: { apiKey: string; location: unknown; children: ReactNode }) => (
	<Provider store={makeStore(apiKey)}>
		<MessageRoomProvider>
			<MessageProvider item={makeItem(location)}>{children}</MessageProvider>
		</MessageRoomProvider>
	</Provider>
);

const SAMPLE_LOCATION = { type: 'Point', coordinates: [10.5, 20.25] };

export default {
	title: 'Message/Location'
};

export const WithKey = () => (
	<StoryWrapper apiKey='STORY-KEY' location={SAMPLE_LOCATION}>
		<LocationLeaf />
	</StoryWrapper>
);

export const WithoutKey = () => (
	<StoryWrapper apiKey='' location={SAMPLE_LOCATION}>
		<LocationLeaf />
	</StoryWrapper>
);

export const InvalidCoordinates = () => (
	<StoryWrapper apiKey='STORY-KEY' location={{ type: 'Point', coordinates: [NaN, 20.25] }}>
		<LocationLeaf />
	</StoryWrapper>
);

export const OriginCoordinates = () => (
	<StoryWrapper apiKey='STORY-KEY' location={{ type: 'Point', coordinates: [0, 0] }}>
		<LocationLeaf />
	</StoryWrapper>
);
