import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { FlatList, View } from 'react-native';
import { Provider } from 'react-redux';

import RoomMembersView from '../index';
import { setUser } from '~/actions/login';
import { getRoomMembers } from '~/lib/services/restApi';
import { initStore } from '~/lib/store/auxStore';
import { mockedStore } from '~/reducers/mockedStore';

jest.mock('@react-navigation/native', () => jest.requireActual('@react-navigation/native'));

jest.mock('~/lib/services/restApi', () => ({
	getRoomMembers: jest.fn(),
	getRoomRoles: jest.fn()
}));

jest.mock('~/lib/hooks/usePermissions', () => ({
	usePermissions: () => [false, false, false, false, false]
}));

jest.mock('~/lib/hooks/useMasterDetail', () => ({
	useMasterDetail: () => false
}));

jest.mock('~/containers/ActionSheet/Provider', () => ({
	useActionSheet: () => ({ showActionSheet: jest.fn() })
}));

jest.mock('../components/ActionsSection', () => () => null);

type TMember = { _id: string; username: string };
type TParams = Parameters<typeof getRoomMembers>[0];

const createMember = (id: string): TMember => ({ _id: id, username: id });

const createPage = ({ skip }: TParams, prefix = 'user') =>
	Array.from({ length: 25 }, (_, index) => createMember(`${prefix}${skip + index}`));

const answerWith = (answer: (params: TParams) => TMember[] | Promise<TMember[]>) =>
	jest.mocked(getRoomMembers).mockImplementation(params => Promise.resolve(answer(params)) as any);

const holdNextRequest = () => {
	let release: (members: TMember[]) => void = () => {};
	jest.mocked(getRoomMembers).mockImplementationOnce(() => new Promise<any>(resolve => (release = resolve)));
	return (members: TMember[]) => act(async () => release(members));
};

const requests = () =>
	jest.mocked(getRoomMembers).mock.calls.map(([{ skip, type, filter }]) => ({
		skip,
		type,
		filter
	}));

const listedIds = () => (screen.UNSAFE_getByType(FlatList).props.data as TMember[]).map(member => member._id);

const settle = () => act(() => jest.advanceTimersByTimeAsync(600));

const openMembers = async () => {
	const Stack = createNativeStackNavigator();
	const navigation = createNavigationContainerRef<any>();
	render(
		<Provider store={mockedStore}>
			<NavigationContainer ref={navigation}>
				<Stack.Navigator>
					<Stack.Screen name='Home' component={View} />
					<Stack.Screen name='RoomMembersView' component={RoomMembersView} />
					<Stack.Screen name='AddUsers' component={View} />
				</Stack.Navigator>
			</NavigationContainer>
		</Provider>
	);
	await act(async () =>
		navigation.navigate('RoomMembersView', { rid: 'room-id', room: { rid: 'room-id', t: 'c', name: 'general' }, joined: true })
	);
	await settle();

	return {
		leave: async () => {
			await act(async () => navigation.navigate('AddUsers'));
			await settle();
		},
		comeBack: async () => {
			await act(async () => navigation.goBack());
			await settle();
		},
		chooseOnline: async (meanwhile: () => unknown = () => {}) => {
			const options = navigation.getCurrentOptions() as any;
			const [filterAction] = options.headerRight().props.actions;
			await act(async () => {
				filterAction.menu[0].onPress();
				await meanwhile();
			});
			await settle();
		},
		search: async (text: string) => {
			fireEvent.changeText(screen.getByTestId('room-members-view-search'), text);
			await settle();
		},
		reachEnd: async () => {
			await act(async () => {
				screen.UNSAFE_getByType(FlatList).props.onEndReached();
			});
			await settle();
		}
	};
};

describe('RoomMembersView refresh', () => {
	beforeAll(() => {
		initStore(mockedStore);
		mockedStore.dispatch(setUser({ id: 'logged-user-id' }));
	});

	beforeEach(() => {
		jest.useFakeTimers();
		jest.mocked(getRoomMembers).mockReset();
		answerWith(params => createPage(params));
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('requests the first page once on open', async () => {
		await openMembers();

		expect(requests()).toEqual([{ skip: 0, type: 'all', filter: '' }]);
	});

	it('keeps the Online filter and the search text on return', async () => {
		const members = await openMembers();
		await members.chooseOnline();
		await members.search('jane');
		await members.leave();
		jest.mocked(getRoomMembers).mockClear();

		await members.comeBack();

		expect(requests()).toEqual([{ skip: 0, type: 'online', filter: 'jane' }]);
		expect(screen.getByTestId('room-members-view-search').props.value).toBe('jane');
	});

	it('shows a newly added member on return', async () => {
		const members = await openMembers();
		await members.leave();
		answerWith(params => [createMember('added'), ...createPage(params).slice(1)]);

		await members.comeBack();

		expect(listedIds()).toHaveLength(25);
		expect(screen.getByTestId('room-members-view-item-added')).toBeTruthy();
	});

	it('refreshes on return after the last page was reached', async () => {
		answerWith(() => [createMember('first')]);
		const members = await openMembers();
		await members.leave();
		answerWith(() => [createMember('first'), createMember('added')]);

		await members.comeBack();

		expect(listedIds()).toEqual(['first', 'added']);
	});

	it('asks for the second page when scrolling after return', async () => {
		const members = await openMembers();
		await members.reachEnd();
		await members.reachEnd();
		await members.leave();
		await members.comeBack();
		jest.mocked(getRoomMembers).mockClear();

		await members.reachEnd();

		expect(requests()).toEqual([{ skip: 25, type: 'all', filter: '' }]);
		expect(listedIds()).toHaveLength(50);
	});

	it('ignores a page that answers after the refresh on return', async () => {
		const members = await openMembers();
		const answerLate = holdNextRequest();
		await members.reachEnd();
		await members.leave();
		await members.comeBack();

		await answerLate([createMember('late')]);

		expect(listedIds()).toHaveLength(25);
		expect(listedIds()).not.toContain('late');
	});

	it('drops a page that answered while away from the refreshed list', async () => {
		const members = await openMembers();
		const answerWhileAway = holdNextRequest();
		await members.reachEnd();
		await members.leave();
		await answerWhileAway([createMember('away')]);

		await members.comeBack();

		expect(listedIds()).toHaveLength(25);
		expect(listedIds()).not.toContain('away');
	});

	it('shows the members of the newly chosen status when it changes during the refresh on return', async () => {
		const members = await openMembers();
		await members.leave();
		const answerRefresh = holdNextRequest();
		await members.comeBack();
		jest.mocked(getRoomMembers).mockClear();
		answerWith(() => [createMember('online')]);

		await members.chooseOnline();
		await answerRefresh([createMember('offline')]);

		expect(requests()).toEqual([{ skip: 0, type: 'online', filter: '' }]);
		expect(listedIds()).toEqual(['online']);
	});

	it('ignores an older answer that arrives while the status is changing', async () => {
		const members = await openMembers();
		await members.leave();
		const answerRefresh = holdNextRequest();
		await members.comeBack();
		jest.mocked(getRoomMembers).mockClear();
		answerWith(() => [createMember('online')]);

		await members.chooseOnline(() => answerRefresh([createMember('offline')]));

		expect(requests()).toEqual([{ skip: 0, type: 'online', filter: '' }]);
		expect(listedIds()).toEqual(['online']);
	});
});
