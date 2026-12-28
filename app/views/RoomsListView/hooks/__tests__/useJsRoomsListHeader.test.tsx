import { type ReactElement, type Ref } from 'react';
import { act, render } from '@testing-library/react-native';

import { useJsRoomsListHeader } from '../useJsRoomsListHeader';

let mockConnected = false;
const mockKeyboardListeners = new Set<() => void>();
const mockFocus = jest.fn();
const mockScreenOptions: { headerLeft?: () => ReactElement } = {};
const mockParentNavigation = { isFocused: () => true, addListener: () => () => {} };
const mockHeaderState = {
	navigation: {
		setOptions: (options: object) => Object.assign(mockScreenOptions, options),
		getParent: () => mockParentNavigation
	},
	isMasterDetail: true,
	disabled: false,
	badgeColor: undefined,
	troubleshootActions: [],
	browseActions: [],
	onDrawerPress: () => {}
};

jest.mock('~/lib/methods/helpers/externalInput', () => ({
	isExternalKeyboardConnected: () => mockConnected,
	subscribeExternalKeyboard: (listener: () => void) => {
		mockKeyboardListeners.add(listener);
		return () => mockKeyboardListeners.delete(listener);
	}
}));
jest.mock('../useRoomsListHeaderState', () => ({ useRoomsListHeaderState: () => mockHeaderState }));
jest.mock('../../components/Header', () => ({ __esModule: true, default: () => null }));
jest.mock('~/lib/methods/helpers/navigation/headerActions', () => ({ headerRightActions: () => ({}) }));
jest.mock('~/containers/Header/components/HeaderButton', () => {
	const { useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
	return {
		Drawer: ({ ref }: { ref: Ref<{ focus: () => void }> }) => {
			useImperativeHandle(ref, () => ({ focus: mockFocus }));
			return null;
		}
	};
});

const flushImmediates = () => new Promise(resolve => setImmediate(resolve));

const RoomsListHeader = () => {
	useJsRoomsListHeader();
	return null;
};

const renderHeader = async () => {
	render(<RoomsListHeader />);
	render(mockScreenOptions.headerLeft!());
	await act(flushImmediates);
};

describe('useJsRoomsListHeader on a tablet', () => {
	beforeEach(() => {
		mockConnected = false;
		mockKeyboardListeners.clear();
		mockFocus.mockClear();
	});

	it('focuses the drawer button when it opens with a keyboard connected', async () => {
		mockConnected = true;
		await renderHeader();
		expect(mockFocus).toHaveBeenCalled();
	});

	it('leaves focus where it is when a keyboard connects later', async () => {
		await renderHeader();

		mockConnected = true;
		await act(async () => {
			mockKeyboardListeners.forEach(listener => listener());
			await flushImmediates();
		});
		expect(mockFocus).not.toHaveBeenCalled();
	});
});
