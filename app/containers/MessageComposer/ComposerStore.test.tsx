import { useContext } from 'react';
import { render, renderHook } from '@testing-library/react-native';

import { ComposerProvider, ComposerStoreContext, useComposerRid, useComposerRoomTitle } from './ComposerStore';

const fullProps = () => ({
	rid: 'rid-1',
	t: 'c',
	tmid: 'tmid-1',
	roomTitle: 'Room 1',
	sharing: false,
	editCancel: jest.fn(),
	editRequest: jest.fn(() => Promise.resolve()),
	onRemoveQuoteMessage: jest.fn(),
	onSendMessage: jest.fn()
});

describe('ComposerStore', () => {
	it('re-renders useComposerRoomTitle when roomTitle changes', () => {
		const spy = jest.fn();

		const Probe = () => {
			const roomTitle = useComposerRoomTitle();
			spy(roomTitle);
			return null;
		};
		const Parent = ({ roomTitle }: { roomTitle: string }) => {
			const props = fullProps();
			return (
				<ComposerProvider
					rid={props.rid}
					t={props.t}
					tmid={props.tmid}
					roomTitle={roomTitle}
					sharing={props.sharing}
					editCancel={props.editCancel}
					editRequest={props.editRequest}
					onRemoveQuoteMessage={props.onRemoveQuoteMessage}
					onSendMessage={props.onSendMessage}>
					<Probe />
				</ComposerProvider>
			);
		};

		const { rerender } = render(<Parent roomTitle='old' />);
		expect(spy).toHaveBeenLastCalledWith('old');

		rerender(<Parent roomTitle='new' />);
		expect(spy).toHaveBeenLastCalledWith('new');
	});

	it('throws when a composer hook is used outside a ComposerProvider', () => {
		const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

		expect(() => renderHook(() => useComposerRid())).toThrow('Composer store hooks must be used within a ComposerProvider');

		consoleError.mockRestore();
	});

	it('keeps the same store instance across re-renders (does not recreate on prop change)', () => {
		const props = fullProps();
		const spy = jest.fn();

		const Probe = () => {
			spy(useContext(ComposerStoreContext));
			return null;
		};
		const Parent = ({ sharing }: { sharing: boolean }) => (
			<ComposerProvider {...props} sharing={sharing}>
				<Probe />
			</ComposerProvider>
		);

		const { rerender } = render(<Parent sharing={false} />);
		const first = spy.mock.calls[0][0];

		rerender(<Parent sharing />);
		const last = spy.mock.calls[spy.mock.calls.length - 1][0];

		expect(last).toBe(first);
	});
});
