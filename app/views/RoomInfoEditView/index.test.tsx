import { fireEvent, render, screen } from '@testing-library/react-native';
import { type ComponentProps } from 'react';
import { Provider } from 'react-redux';

import { encryptionSet } from '~/actions/encryption';
import { getSubscriptionByRoomId } from '~/lib/database/services/Subscription';
import { saveRoomSettings } from '~/lib/services/restApi';
import { initStore } from '~/lib/store/auxStore';
import { createMockedStore } from '~/reducers/mockedStore';
import RoomInfoEditView from './index';

jest.mock('~/lib/database/services/Subscription', () => ({ getSubscriptionByRoomId: jest.fn() }));
jest.mock('~/lib/services/restApi', () => ({ saveRoomSettings: jest.fn() }));
jest.mock('~/lib/hooks/usePermissions', () => ({ usePermissions: () => [] }));
jest.mock('~/containers/Avatar', () => ({ AvatarWithEdit: () => null }));

const encryptedId = 'room-info-edit-switch-encrypted';
const publicId = 'room-info-edit-view-t';

async function renderRoom(t: 'p' | 'c', encrypted = false, enabled = true) {
	const store = createMockedStore();
	initStore(store);
	store.dispatch(encryptionSet(enabled));
	(getSubscriptionByRoomId as jest.Mock).mockResolvedValue({
		rid: 'rid',
		name: 'test-room',
		t,
		encrypted,
		sysMes: [],
		ro: false
	});
	const props = { navigation: { setOptions: jest.fn() }, route: { params: { rid: 'rid' } } } as unknown as ComponentProps<
		typeof RoomInfoEditView
	>;
	render(
		<Provider store={store}>
			<RoomInfoEditView {...props} />
		</Provider>
	);
	await screen.findByDisplayValue('test-room');
}

describe('RoomInfoEditView encryption', () => {
	beforeEach(() => jest.clearAllMocks());

	it.each([false, true])('allows changing private room encryption from %s', async encrypted => {
		await renderRoom('p', encrypted);
		const toggle = screen.getByTestId(encryptedId);
		expect(toggle.props.disabled).toBe(false);
		expect(toggle.props.value).toBe(encrypted);
		fireEvent(toggle, 'valueChange', !encrypted);
		fireEvent.press(screen.getByTestId('room-info-edit-view-submit'));
		expect(saveRoomSettings).toHaveBeenCalledWith('rid', expect.objectContaining({ encrypted: !encrypted }));
	});

	it('allows encryption only after making a public channel private', async () => {
		await renderRoom('c');
		expect(screen.getByTestId(encryptedId).props.disabled).toBe(true);
		fireEvent(screen.getByTestId(publicId), 'valueChange', false);
		expect(screen.getByTestId(encryptedId).props.disabled).toBe(false);
		expect(screen.getByTestId(encryptedId).props.value).toBe(false);
	});

	it('clears encryption when making a private room public', async () => {
		await renderRoom('p', true);
		fireEvent(screen.getByTestId(publicId), 'valueChange', true);
		expect(screen.getByTestId(encryptedId).props.disabled).toBe(true);
		expect(screen.getByTestId(encryptedId).props.value).toBe(false);
		fireEvent.press(screen.getByTestId('room-info-edit-view-submit'));
		expect(saveRoomSettings).toHaveBeenCalledWith('rid', expect.objectContaining({ roomType: 'c', encrypted: false }));
	});

	it('hides the switch when workspace encryption is disabled', async () => {
		await renderRoom('p', false, false);
		expect(screen.queryByTestId(encryptedId)).toBeNull();
	});
});
