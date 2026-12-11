import { renderHook } from '@testing-library/react-native';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { type IPendingMessages } from '../../mergePendingMessages';
import { useRowKeys } from '../useRowKeys';

const FIRST_ATTEMPT = new Date('2026-01-01T12:00:00Z');
const SECOND_ATTEMPT = new Date('2026-01-01T12:05:00Z');

const tempMessage = (id: string, ts: Date, fileId?: string) =>
	({ id, ts, ...(fileId ? { file: { _id: fileId } } : {}) }) as TAnyMessageModel;

const sentMessage = (id: string, fileId: string) =>
	({ id, ts: new Date(), attachments: [{ image_url: `/file-upload/${fileId}/pic.jpg` }] }) as TAnyMessageModel;

const sending = (...messages: TAnyMessageModel[]): IPendingMessages => ({ sending: messages, failed: [] });

type TProps = { pendingMessages: IPendingMessages; messages: TAnyMessageModel[] };

const renderRowKeys = (pendingMessages: IPendingMessages, messages: TAnyMessageModel[]) =>
	renderHook((props: TProps) => useRowKeys(props.pendingMessages, props.messages), {
		initialProps: { pendingMessages, messages }
	});

const keysOf = (keyExtractor: (message: TAnyMessageModel) => string, messages: TAnyMessageModel[]) =>
	messages.map(message => keyExtractor(message));

describe('useRowKeys', () => {
	it('keys a message by its id when no upload sent it', () => {
		const message = sentMessage('sent-1', 'file-1');
		const { result } = renderRowKeys(sending(), [message]);

		expect(result.current.keyExtractor(message)).toBe('sent-1');
	});

	it('gives the sent message the key of the upload attempt that sent it, even after the upload record is gone', () => {
		const temp = tempMessage('upload-1', FIRST_ATTEMPT, 'file-1');
		const sent = sentMessage('sent-1', 'file-1');
		const { result, rerender } = renderRowKeys(sending(temp), [temp]);
		const tempKey = result.current.keyExtractor(temp);

		rerender({ pendingMessages: sending(temp), messages: [sent] });
		expect(result.current.keyExtractor(sent)).toBe(tempKey);

		rerender({ pendingMessages: sending(), messages: [sent] });
		expect(result.current.keyExtractor(sent)).toBe(tempKey);
		expect(result.current.getRowKey('sent-1')).toBe(tempKey);
		expect(result.current.getRowKey('upload-1')).toBe(tempKey);
	});

	it('keeps keys unique when another message points at the same uploaded file', () => {
		const temp = tempMessage('upload-1', FIRST_ATTEMPT, 'file-1');
		const sent = sentMessage('sent-1', 'file-1');
		const forwarded = sentMessage('forwarded-1', 'file-1');
		const { result, rerender } = renderRowKeys(sending(temp), [temp]);
		const tempKey = result.current.keyExtractor(temp);

		rerender({ pendingMessages: sending(), messages: [forwarded, sent] });

		expect(result.current.keyExtractor(sent)).toBe(tempKey);
		expect(result.current.keyExtractor(forwarded)).toBe('forwarded-1');
	});

	it('keeps keys unique when the same file is sent again from the same path', () => {
		const firstTemp = tempMessage('upload-1', FIRST_ATTEMPT, 'file-1');
		const firstSent = sentMessage('sent-1', 'file-1');
		const secondTemp = tempMessage('upload-1', SECOND_ATTEMPT);
		const { result, rerender } = renderRowKeys(sending(firstTemp), [firstTemp]);

		rerender({ pendingMessages: sending(firstTemp), messages: [firstSent] });
		rerender({ pendingMessages: sending(secondTemp), messages: [secondTemp, firstSent] });

		const keys = keysOf(result.current.keyExtractor, [secondTemp, firstSent]);
		expect(new Set(keys).size).toBe(2);
	});

	it('keeps keys unique when a retried upload races the first attempt that was posted late', () => {
		const firstAttempt = tempMessage('upload-1', FIRST_ATTEMPT, 'file-1');
		const retry = tempMessage('upload-1', SECOND_ATTEMPT);
		const lateSent = sentMessage('sent-1', 'file-1');
		const { result, rerender } = renderRowKeys(sending(firstAttempt), [firstAttempt]);

		rerender({ pendingMessages: sending(retry), messages: [retry, lateSent] });

		const keys = keysOf(result.current.keyExtractor, [retry, lateSent]);
		expect(new Set(keys).size).toBe(2);
	});

	it('keeps the key of a sent message that was listed before its upload saved the file id', () => {
		const tempWithoutFile = tempMessage('upload-1', FIRST_ATTEMPT);
		const sent = sentMessage('sent-1', 'file-1');
		const { result, rerender } = renderRowKeys(sending(tempWithoutFile), [tempWithoutFile, sent]);

		rerender({ pendingMessages: sending(tempMessage('upload-1', FIRST_ATTEMPT, 'file-1')), messages: [sent] });

		expect(result.current.keyExtractor(sent)).toBe('sent-1');
	});
});
