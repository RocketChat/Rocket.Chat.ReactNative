import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { Image as ExpoImage } from 'expo-image';
import { settings as RocketChatSettings } from '@rocket.chat/sdk';

import { createMockedStore } from '~/reducers/mockedStore';
import { updateSettings } from '~/actions/settings';
import { selectServerSuccess } from '~/actions/server';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { MessageRoomProvider } from '~/containers/message/stores/MessageRoomStore';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import { messagesStatus } from '~/lib/constants/messagesStatus';
import { openLocationInMaps } from '~/lib/methods/helpers/location';
import * as LocationModule from '../Location';

jest.mock('~/lib/methods/helpers/location', () => ({
	...jest.requireActual('~/lib/methods/helpers/location'),
	openLocationInMaps: jest.fn(() => Promise.resolve())
}));

const Location: () => JSX.Element | null = (LocationModule as any).Location ?? (LocationModule as any).default;

const mockedOpen = openLocationInMaps as jest.Mock;

const SERVER = 'https://open.rocket.chat';
const KEY = 'AIza-key-1';
// GeoJSON order: [longitude, latitude]
const VALID = { type: 'Point', coordinates: [10.5, 20.25] };

const makeStore = (options: { key?: string; enabled?: boolean } = {}) => {
	const key = 'key' in options ? options.key : KEY;
	const enabled = options.enabled ?? true;
	const store = createMockedStore();
	store.dispatch(selectServerSuccess({ server: SERVER, version: '', name: '' }));
	store.dispatch(updateSettings('MapView_Enabled', enabled as boolean));
	if (key !== undefined) {
		store.dispatch(updateSettings('MapView_GMapsAPIKey', key));
	}
	return store;
};

const layOut = (width: number) =>
	act(() => {
		fireEvent(screen.UNSAFE_root.findAll(node => node.props.onLayout)[0], 'layout', {
			nativeEvent: { layout: { width, height: 0, x: 0, y: 0 } }
		});
	});

const renderLocation = (location: unknown, { store = makeStore(), width = 300, extra = {} as Record<string, unknown> } = {}) => {
	const item = {
		id: 'msg-id',
		msg: '',
		u: { _id: 'author-id', username: 'rocket.cat' },
		location,
		...extra
	} as unknown as TAnyMessageModel;

	const tree = (it: TAnyMessageModel, s: ReturnType<typeof makeStore>) => (
		<Provider store={s}>
			<MessageRoomProvider>
				<MessageProvider item={it}>
					<Location />
				</MessageProvider>
			</MessageRoomProvider>
		</Provider>
	);

	const result = render(tree(item, store));
	if (width && screen.toJSON()) {
		layOut(width);
	}
	return { ...result, store };
};

const imageSource = () =>
	screen.UNSAFE_getByType(ExpoImage).props.source as {
		uri: string;
		headers: Record<string, string>;
	};

describe('Location message component', () => {
	beforeEach(() => {
		mockedOpen.mockClear();
	});

	describe('card with a key', () => {
		it('renders exactly one image card labelled "Shared location"', () => {
			renderLocation(VALID);

			expect(screen.UNSAFE_getAllByType(ExpoImage)).toHaveLength(1);
			expect(screen.getAllByLabelText('Shared location')).toHaveLength(1);
			expect(screen.queryByText('View location')).toBeNull();
		});

		it('the image URL is the static map of lat,lng built from GeoJSON [lng, lat]', () => {
			renderLocation(VALID);

			const url = new URL(imageSource().uri);
			expect(`${url.origin}${url.pathname}`).toBe('https://maps.googleapis.com/maps/api/staticmap');
			expect(url.searchParams.get('center')).toBe('20.25,10.5');
			expect(url.searchParams.get('markers')).toBe('color:red|20.25,10.5');
			expect(url.searchParams.get('key')).toBe(KEY);
		});

		it('sends only a Referer header with the Workspace URL and a trailing slash', () => {
			renderLocation(VALID);

			expect(imageSource().headers).toEqual({ Referer: `${SERVER}/` });
		});

		it('never forwards customHeaders (Workspace auth) to Google', () => {
			const previous = RocketChatSettings.customHeaders;
			RocketChatSettings.customHeaders = {
				Authorization: 'Basic c2VjcmV0',
				'X-Custom': 'custom'
			};
			try {
				renderLocation(VALID);

				const { headers } = imageSource();
				expect(headers).toEqual({ Referer: `${SERVER}/` });
				expect(JSON.stringify(headers)).not.toContain('Basic');
				expect(JSON.stringify(imageSource())).not.toContain('c2VjcmV0');
			} finally {
				RocketChatSettings.customHeaders = previous;
			}
		});

		it('the Workspace key reaches only maps.googleapis.com, never the Workspace host', () => {
			renderLocation(VALID);

			expect(new URL(imageSource().uri).host).toBe('maps.googleapis.com');
		});

		it('trims a key with surrounding whitespace', () => {
			renderLocation(VALID, { store: makeStore({ key: `  ${KEY}  ` }) });

			expect(new URL(imageSource().uri).searchParams.get('key')).toBe(KEY);
		});

		it('encodes a key with special characters', () => {
			renderLocation(VALID, { store: makeStore({ key: 'k&e=y#1' }) });

			expect(imageSource().uri).toContain(`key=${encodeURIComponent('k&e=y#1')}`);
		});

		it('clamps the requested width to 640 when the measured width is larger', () => {
			renderLocation(VALID, { width: 2000 });

			const [w, h] = (new URL(imageSource().uri).searchParams.get('size') as string).split('x').map(Number);
			expect(w).toBe(640);
			expect(h).toBeGreaterThanOrEqual(1);
			expect(h).toBeLessThanOrEqual(640);
		});

		it('requests no map while the width is not measured yet (0)', () => {
			renderLocation(VALID, { width: 0 });

			expect(screen.UNSAFE_queryByType(ExpoImage)).toBeNull();
			expect(screen.getByLabelText('Shared location')).toBeOnTheScreen();
			expect(screen.queryByText('View location')).toBeNull();
		});

		it('pressing the map opens maps with latitude/longitude from [lng, lat]', () => {
			renderLocation(VALID);

			fireEvent.press(screen.getByLabelText('Shared location'));

			expect(mockedOpen).toHaveBeenCalledTimes(1);
			expect(mockedOpen).toHaveBeenCalledWith({ latitude: 20.25, longitude: 10.5 }, expect.any(String));
		});

		it('[0, 0] renders a card (web hides it, mobile does not)', () => {
			renderLocation({ type: 'Point', coordinates: [0, 0] });

			expect(screen.UNSAFE_getAllByType(ExpoImage)).toHaveLength(1);
			expect(new URL(imageSource().uri).searchParams.get('center')).toBe('0,0');
		});

		it('a single 0 coordinate renders a card', () => {
			renderLocation({ type: 'Point', coordinates: [0, 45] });

			expect(new URL(imageSource().uri).searchParams.get('center')).toBe('45,0');
		});
	});

	describe('fallback link', () => {
		it('without a key it shows "View location" with a pin icon and no image', () => {
			renderLocation(VALID, { store: makeStore({ key: '' }) });

			expect(screen.getByText('View location')).toBeOnTheScreen();
			expect(screen.UNSAFE_queryByType(ExpoImage)).toBeNull();
			expect(screen.UNSAFE_queryAllByProps({ name: 'pin-map' }).length).toBeGreaterThan(0);
		});

		it('a missing key setting (never synced) behaves like an empty key', () => {
			renderLocation(VALID, { store: makeStore({ key: undefined }) });

			expect(screen.getByText('View location')).toBeOnTheScreen();
			expect(screen.UNSAFE_queryByType(ExpoImage)).toBeNull();
		});

		it('tapping "View location" opens maps', () => {
			renderLocation(VALID, { store: makeStore({ key: '' }) });

			fireEvent.press(screen.getByText('View location'));

			expect(mockedOpen).toHaveBeenCalledTimes(1);
			expect(mockedOpen).toHaveBeenCalledWith({ latitude: 20.25, longitude: 10.5 }, expect.any(String));
		});

		it('switches to the link after the image fails to load (403, offline, DNS)', () => {
			renderLocation(VALID);

			act(() => {
				screen.UNSAFE_getByType(ExpoImage).props.onError({ error: 'HTTP 403' });
			});

			expect(screen.UNSAFE_queryByType(ExpoImage)).toBeNull();
			expect(screen.getByText('View location')).toBeOnTheScreen();
			expect(screen.UNSAFE_queryAllByProps({ name: 'pin-map' }).length).toBeGreaterThan(0);
		});

		it('still exactly one card after the error (never both image and link)', () => {
			renderLocation(VALID);

			act(() => {
				screen.UNSAFE_getByType(ExpoImage).props.onError({ error: 'offline' });
			});

			expect(screen.UNSAFE_queryAllByType(ExpoImage)).toHaveLength(0);
			expect(screen.getAllByText('View location')).toHaveLength(1);
		});

		it('tapping the link after an image error still opens maps', () => {
			renderLocation(VALID);
			act(() => {
				screen.UNSAFE_getByType(ExpoImage).props.onError({ error: 'HTTP 403' });
			});

			fireEvent.press(screen.getByText('View location'));

			expect(mockedOpen).toHaveBeenCalledWith({ latitude: 20.25, longitude: 10.5 }, expect.any(String));
		});
	});

	describe('undelivered message', () => {
		it('shows the "View location" link and requests no map for a failed message', () => {
			renderLocation(VALID, { extra: { status: messagesStatus.ERROR } });

			expect(screen.UNSAFE_queryByType(ExpoImage)).toBeNull();
			expect(screen.getByText('View location')).toBeOnTheScreen();
		});

		it('keeps the map-sized placeholder and requests no map while the message is sending', () => {
			renderLocation(VALID, { extra: { status: messagesStatus.TEMP } });

			expect(screen.UNSAFE_queryByType(ExpoImage)).toBeNull();
			expect(screen.queryByText('View location')).toBeNull();
			expect(screen.getByLabelText('Shared location')).toBeOnTheScreen();
		});

		it('requests the map once the message is sent', () => {
			renderLocation(VALID, { extra: { status: messagesStatus.SENT } });

			expect(screen.UNSAFE_getAllByType(ExpoImage)).toHaveLength(1);
		});
	});

	describe('invalid coordinates', () => {
		it.each([
			['undefined', undefined],
			['null', null],
			['coordinates missing', { type: 'Point' }],
			['coordinates not an array', { type: 'Point', coordinates: '10,20' }],
			['wrong length', { type: 'Point', coordinates: [10] }],
			['three entries', { type: 'Point', coordinates: [10, 20, 30] }],
			['NaN', { type: 'Point', coordinates: [NaN, 20] }],
			['Infinity', { type: 'Point', coordinates: [10, Infinity] }],
			['strings', { type: 'Point', coordinates: ['10', '20'] }],
			['latitude out of range', { type: 'Point', coordinates: [10, 91] }],
			['longitude out of range', { type: 'Point', coordinates: [181, 20] }]
		])('renders nothing and does not crash for %s', (_name, location) => {
			renderLocation(location);

			expect(screen.UNSAFE_queryByType(ExpoImage)).toBeNull();
			expect(screen.queryByText('View location')).toBeNull();
			expect(screen.queryByLabelText('Shared location')).toBeNull();
			expect(screen.toJSON()).toBeNull();
		});

		it('invalid coordinates render nothing even without a key', () => {
			renderLocation({ type: 'Point', coordinates: [NaN, NaN] }, { store: makeStore({ key: '' }) });

			expect(screen.queryByText('View location')).toBeNull();
			expect(screen.toJSON()).toBeNull();
		});
	});

	describe('workspace switch', () => {
		it('uses the key of the active Workspace and follows a Workspace switch', () => {
			const store = makeStore({ key: 'KEY-WORKSPACE-A' });
			renderLocation(VALID, { store });
			expect(new URL(imageSource().uri).searchParams.get('key')).toBe('KEY-WORKSPACE-A');

			act(() => {
				store.dispatch(updateSettings('MapView_GMapsAPIKey', 'KEY-WORKSPACE-B'));
			});

			expect(new URL(imageSource().uri).searchParams.get('key')).toBe('KEY-WORKSPACE-B');
			expect(imageSource().uri).not.toContain('KEY-WORKSPACE-A');
		});

		it('the Referer follows the active Workspace URL', () => {
			const store = makeStore();
			renderLocation(VALID, { store });

			act(() => {
				store.dispatch(
					selectServerSuccess({
						server: 'https://other.example.com',
						version: '',
						name: ''
					})
				);
			});

			expect(imageSource().headers).toEqual({
				Referer: 'https://other.example.com/'
			});
		});

		it('clearing the key switches an already rendered card to the link', () => {
			const store = makeStore();
			renderLocation(VALID, { store });

			act(() => {
				store.dispatch(updateSettings('MapView_GMapsAPIKey', ''));
			});

			expect(screen.UNSAFE_queryByType(ExpoImage)).toBeNull();
			expect(screen.getByText('View location')).toBeOnTheScreen();
		});
	});
});
