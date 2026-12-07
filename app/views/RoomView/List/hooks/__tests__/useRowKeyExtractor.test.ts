import { renderHook } from '@testing-library/react-native';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { type IPendingMessages } from '../../mergePendingMessages';
import { useRowKeyExtractor } from '../useRowKeyExtractor';

const tempMessage = (id: string, fileId?: string) => ({ id, ...(fileId ? { file: { _id: fileId } } : {}) }) as TAnyMessageModel;

const sentMessage = (id: string, fileId: string) =>
	({ id, attachments: [{ image_url: `/file-upload/${fileId}/pic.jpg` }] }) as TAnyMessageModel;

const sending = (...messages: TAnyMessageModel[]): IPendingMessages => ({ sending: messages, failed: [] });

const renderKeyExtractor = (pendingMessages: IPendingMessages, messages: TAnyMessageModel[]) =>
	renderHook(
		(props: { pendingMessages: IPendingMessages; messages: TAnyMessageModel[] }) =>
			useRowKeyExtractor(props.pendingMessages, props.messages),
		{
			initialProps: { pendingMessages, messages }
		}
	);

describe('useRowKeyExtractor', () => {
	it('keys a message by its id when no upload sent it', () => {
		const message = sentMessage('sent-1', 'file-1');
		const { result } = renderKeyExtractor(sending(), [message]);

		expect(result.current(message)).toBe('sent-1');
	});

	it('keys the sent message with the temp message id of the upload that sent it', () => {
		const temp = tempMessage('upload-1', 'file-1');
		const sent = sentMessage('sent-1', 'file-1');
		const { result, rerender } = renderKeyExtractor(sending(temp), [temp]);

		rerender({ pendingMessages: sending(temp), messages: [sent] });

		expect(result.current(sent)).toBe('upload-1');
	});

	it('keeps the temp message id after the upload record is gone', () => {
		const temp = tempMessage('upload-1', 'file-1');
		const sent = sentMessage('sent-1', 'file-1');
		const { result, rerender } = renderKeyExtractor(sending(temp), [temp]);

		rerender({ pendingMessages: sending(), messages: [sent] });

		expect(result.current(sent)).toBe('upload-1');
	});

	it('keys a message by its id when the upload has no uploaded file yet', () => {
		const temp = tempMessage('upload-1');
		const sent = sentMessage('sent-1', 'file-1');
		const { result, rerender } = renderKeyExtractor(sending(temp), [temp]);

		rerender({ pendingMessages: sending(temp), messages: [temp, sent] });

		expect(result.current(temp)).toBe('upload-1');
		expect(result.current(sent)).toBe('sent-1');
	});
});
