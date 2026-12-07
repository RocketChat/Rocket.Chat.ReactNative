import { fireEvent, render, within } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { setUser } from '~/actions/login';
import { mockedStore } from '~/reducers/mockedStore';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import { MessageRoomProvider, type MessageRoomState } from '~/containers/message/stores/MessageRoomStore';
import CollapsibleQuote from '../Attachments/CollapsibleQuote';

const testAttachment = {
	ts: '1970-01-01T00:00:00.000Z',
	title: 'Engineering (9 today)',
	text: 'Test title',
	fields: [
		{
			title: 'Out Today:\n',
			value:
				'Ricardo Mellu, 1 day, until Fri Mar 11\nLoma, 1 day, until Fri Mar 11\nAnitta, 3 hours\nDiego Carlitos, 19 days, until Fri Mar 11\nGabriel Vasconcelos, 5 days, until Fri Mar 11\nJorge Leite, 1 day, until Fri Mar 11\nKevin Aleman, 1 day, until Fri Mar 11\nPierre, 1 day, until Fri Mar 11\nTiago Evangelista Pinto, 1 day, until Fri Mar 11'
		}
	],
	attachments: [],
	collapsed: true
};

const initialMockedStoreState = () => {
	mockedStore.dispatch(
		setUser({
			settings: {
				preferences: {
					convertAsciiEmoji: true
				}
			}
		})
	);
};

initialMockedStoreState();

const contextValue: Partial<MessageRoomState> = {
	timeFormat: 'LT'
};

const item = { id: 'collapsible-quote-msg' } as unknown as TAnyMessageModel;

const Render = () => (
	<Provider store={mockedStore}>
		<MessageRoomProvider {...contextValue}>
			<MessageProvider item={item}>
				<CollapsibleQuote attachment={testAttachment} />
			</MessageProvider>
		</MessageRoomProvider>
	</Provider>
);

const touchableTestID = `collapsibleQuoteTouchable-${testAttachment.title}`;

describe('CollapsibleQuote', () => {
	test('text exists and is correct', async () => {
		const collapsibleQuote = render(<Render />);
		const collapsibleQuoteTouchable = await collapsibleQuote.findByTestId(touchableTestID);
		// open
		fireEvent.press(collapsibleQuoteTouchable);
		const open = within(collapsibleQuoteTouchable);
		const textOpen = open.getByLabelText(testAttachment.text);
		expect(textOpen).toBeTruthy();
		// close
		fireEvent.press(collapsibleQuoteTouchable);
		collapsibleQuote.rerender(<Render />);
		const close = within(collapsibleQuoteTouchable);
		const textClosed = close.queryByText(testAttachment.text);
		expect(textClosed).toBeNull();
	});
});
