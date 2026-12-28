import { act, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { Provider } from 'react-redux';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { messagesStatus } from '~/lib/constants/messagesStatus';
import { mockedStore } from '~/reducers/mockedStore';
import { MessageRoomProvider } from '../MessageRoomStore';
import { MessageProvider, useMessageField, useMessageGrouping } from '../MessageStore';

type Raw = Record<string, unknown>;
type StoredModel = TAnyMessageModel & { _raw: Raw; write: (changes: Raw) => void };

const buildStoredModel = (raw: Raw): StoredModel => {
	const subscribers: (() => void)[] = [];
	const model = {
		_raw: { _status: 'synced', _changed: '', _updated_at: 1, ...raw },
		experimentalSubscribe(subscriber: () => void) {
			subscribers.push(subscriber);
			return () => subscribers.splice(subscribers.indexOf(subscriber), 1);
		},
		write(changes: Raw) {
			Object.assign(model._raw, changes, { _updated_at: (model._raw._updated_at as number) + 1 });
			subscribers.forEach(subscriber => subscriber());
		}
	} as unknown as StoredModel;
	['id', 'msg', 'ts', 'u', 'groupable', 'tmid', 't', 'status', 'reactions'].forEach(field =>
		Object.defineProperty(model, field, { get: () => model._raw[field], enumerable: true })
	);
	return model;
};

const WriteBeforeProviderSubscribes = ({ model, changes }: { model: StoredModel; changes: Raw }) => {
	useEffect(() => {
		model.write(changes);
	}, [model, changes]);
	return null;
};

const ShownText = () => <Text testID='shown'>{useMessageField(item => item.msg)}</Text>;

const ShownGrouping = () => <Text testID='shown'>{useMessageGrouping() ? 'header' : 'grouped'}</Text>;

describe('MessageProvider writes that land before it subscribes', () => {
	it('shows the stored message', () => {
		const item = buildStoredModel({ id: 'm1', msg: 'old text' });
		const newText = { msg: 'new text' };
		render(
			<MessageProvider item={item}>
				<WriteBeforeProviderSubscribes model={item} changes={newText} />
				<ShownText />
			</MessageProvider>
		);

		expect(item._raw.msg).toBe('new text');
		expect(screen.getByTestId('shown')).toHaveTextContent('new text');
	});

	it("shows the grouping from the previous message's stored status", () => {
		const user = { _id: 'u1', username: 'alice' };
		const previousItem = buildStoredModel({
			id: 'p0',
			ts: new Date('2024-01-01T09:59:50Z'),
			u: user,
			status: messagesStatus.SENT,
			reactions: []
		});
		const item = buildStoredModel({ id: 'm1', ts: new Date('2024-01-01T10:00:00Z'), u: user, status: messagesStatus.SENT });
		const failed = { status: messagesStatus.ERROR };
		render(
			<Provider store={mockedStore}>
				<MessageRoomProvider broadcast={false} Message_GroupingPeriod={300}>
					<MessageProvider item={item} previousItem={previousItem}>
						<WriteBeforeProviderSubscribes model={previousItem} changes={failed} />
						<ShownGrouping />
					</MessageProvider>
				</MessageRoomProvider>
			</Provider>
		);

		expect(previousItem._raw.status).toBe(messagesStatus.ERROR);
		expect(screen.getByTestId('shown')).toHaveTextContent('header');
	});

	it('renders a row once when its previous message changes after an earlier write', () => {
		const item = buildStoredModel({ id: 'm1', msg: 'old text' });
		const renders = jest.fn();
		const CountRenders = () => {
			renders(useMessageField(message => message.msg));
			return null;
		};
		const tree = (previousItem: StoredModel) => (
			<MessageProvider item={item} previousItem={previousItem}>
				<CountRenders />
			</MessageProvider>
		);
		const { rerender } = render(tree(buildStoredModel({ id: 'p0' })));
		act(() => item.write({ msg: 'new text' }));
		renders.mockClear();

		rerender(tree(buildStoredModel({ id: 'p1' })));

		expect(renders).toHaveBeenCalledTimes(1);
	});
});
