import { act, render } from '@testing-library/react-native';
import { createRef } from 'react';
import { Alert } from 'react-native';
import { Provider } from 'react-redux';

import MessageActions, { type IMessageActions } from '~/containers/MessageActions';
import { type TActionSheetOptions } from '~/containers/ActionSheet/Provider';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { type TSubscriptionModel } from '~/definitions/ISubscription';
import { mockedStore } from '~/reducers/mockedStore';

const mockShowActionSheet = jest.fn<void, [TActionSheetOptions]>();

jest.mock('~/containers/ActionSheet/Provider', () => ({
	useActionSheet: () => ({ showActionSheet: mockShowActionSheet, hideActionSheet: jest.fn() })
}));

jest.mock('~/lib/methods/helpers/hasPermission', () => ({
	hasPermission: (permissions: unknown[]) => Promise.resolve(permissions.map(() => true))
}));

const user = { id: 'user-1', username: 'tester', token: 'token' };

const buildMessage = (fields: Partial<TAnyMessageModel>) =>
	({
		id: 'message-1',
		msg: 'Release planning',
		ts: new Date(),
		u: { _id: user.id, username: user.username },
		...fields
	}) as TAnyMessageModel;

const pressDelete = async (message: TAnyMessageModel) => {
	const messageActionsRef = createRef<IMessageActions>();
	render(
		<Provider store={mockedStore}>
			<MessageActions
				ref={messageActionsRef}
				getRoom={() => ({ rid: 'room-1' }) as TSubscriptionModel}
				user={user}
				editInit={jest.fn()}
				reactionInit={jest.fn()}
				onReactionPress={jest.fn()}
				replyInit={jest.fn()}
				quoteInit={jest.fn()}
				isReadOnly={false}
			/>
		</Provider>
	);
	await act(() => messageActionsRef.current?.showMessageActions(message));
	const [{ options }] = mockShowActionSheet.mock.calls[0];
	options?.find(({ testID }) => testID === 'message-actions-delete')?.onPress?.();
};

describe('MessageActions delete confirmation', () => {
	let alertSpy: jest.SpyInstance;

	beforeEach(() => {
		mockShowActionSheet.mockClear();
		alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
	});

	afterEach(() => {
		alertSpy.mockRestore();
	});

	it('warns that the discussion messages are lost when the message announces a discussion', async () => {
		await pressDelete(buildMessage({ t: 'discussion-created', drid: 'discussion-1' }));

		expect(alertSpy.mock.calls.map(([, warning]) => warning)).toEqual([
			'The message is a discussion you will not be able to recover the messages!'
		]);
	});

	it('warns only about the message itself when it has no discussion', async () => {
		await pressDelete(buildMessage({}));

		expect(alertSpy.mock.calls.map(([, warning]) => warning)).toEqual(['You will not be able to recover this message!']);
	});
});
