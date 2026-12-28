import { act, fireEvent, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';

import ModalBlockView from '../ModalBlockView';
import { mockedStore } from '~/reducers/mockedStore';
import { triggerBlockAction } from '~/lib/apps/actions';
import { renderWithActionSheet } from '~/containers/UIKit/__tests__/testHelpers';

jest.mock(
	'~/containers/KeyboardView',
	() =>
		({ children }: { children: ReactNode }) =>
			children
);
jest.mock(
	'~/containers/ActionSheet/Provider',
	() => jest.requireActual('~/containers/UIKit/__tests__/testHelpers').mockActionSheetProvider
);
jest.mock('~/lib/apps/actions', () => ({
	triggerBlockAction: jest.fn(),
	triggerCancel: jest.fn(),
	triggerSubmitView: jest.fn()
}));

const deferred = () => {
	let resolve!: (close: boolean) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<boolean>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

const renderModal = () => {
	const navigation = { replace: jest.fn(), setOptions: jest.fn(), goBack: jest.fn() };
	const data = {
		appId: 'app-id',
		viewId: 'view-id',
		triggerId: 't',
		view: {
			id: 'view-id',
			title: { type: 'plain_text', text: 'Title' },
			blocks: [{ type: 'actions', blockId: 'acts', elements: [{ type: 'time_picker', actionId: 'when', initialTime: '09:30' }] }]
		}
	};
	renderWithActionSheet(
		<Provider store={mockedStore}>
			<ModalBlockView
				theme='light'
				navigation={navigation as any}
				route={{ key: 'm', name: 'ModalBlockView', params: { data } } as any}
			/>
		</Provider>
	);
};

const label = () => screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel;

const pick = async (hour: number, minute: number) => {
	fireEvent.press(screen.getByTestId('uikit-time-picker-when'));
	await act(async () => {
		fireEvent(
			screen.getByTestId('uikit-time-picker-when-native'),
			'onValueChange',
			{},
			new Date(Date.UTC(2000, 0, 1, hour, minute))
		);
	});
	await act(async () => {
		fireEvent.press(screen.getByTestId('uikit-time-picker-when-confirm'));
	});
};

describe('ModalBlockView time_picker: an older pick answered while a newer one is pending', () => {
	beforeEach(() => jest.clearAllMocks());

	test('keeps showing the newer pick, then shows it once it is answered', async () => {
		const older = deferred();
		const newer = deferred();
		jest.mocked(triggerBlockAction).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
		renderModal();

		await pick(10, 0);
		await pick(11, 0);
		expect(label()).toBe('11:00 AM');

		await act(async () => older.resolve(false));
		expect(label()).toBe('11:00 AM');

		await act(async () => newer.resolve(false));
		expect(label()).toBe('11:00 AM');
	});

	test('shows the older pick when the newer one fails after it', async () => {
		const older = deferred();
		const newer = deferred();
		jest.mocked(triggerBlockAction).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
		renderModal();

		await pick(10, 0);
		await pick(11, 0);
		await act(async () => older.resolve(false));
		await act(async () => newer.reject(new Error('rejected')));

		expect(label()).toBe('10:00 AM');
	});

	test('falls back to a middle pick still being sent when the newest fails', async () => {
		const first = deferred();
		const middle = deferred();
		const newest = deferred();
		jest
			.mocked(triggerBlockAction)
			.mockReturnValueOnce(first.promise)
			.mockReturnValueOnce(middle.promise)
			.mockReturnValueOnce(newest.promise);
		renderModal();

		await pick(10, 0);
		await pick(11, 0);
		await pick(12, 0);
		await act(async () => first.resolve(false));
		expect(label()).toBe('12:00 PM');

		await act(async () => newest.reject(new Error('rejected')));
		expect(label()).toBe('11:00 AM');

		await act(async () => middle.resolve(false));
		expect(label()).toBe('11:00 AM');
	});
});
