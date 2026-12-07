import { useConferenceCallStore } from './useConferenceCallStore';

const state = () => useConferenceCallStore.getState();

describe('useConferenceCallStore', () => {
	beforeEach(() => {
		state().close();
	});

	test('expanding brings a minimized call back', () => {
		state().open({ callId: 'call1', url: 'https://open.rocket.chat/conference/call1' });
		state().minimize();

		state().expand();

		expect(state().expanded).toBe(true);
	});

	test('re-opening the call already loaded does not change its url', () => {
		state().open({ callId: 'call1', url: 'https://open.rocket.chat/conference/call1' });
		state().minimize();

		state().open({ callId: 'call1', url: 'https://open.rocket.chat/conference/call1?rejoined=1' });

		expect(state().url).toEqual('https://open.rocket.chat/conference/call1');
		expect(state().expanded).toBe(true);
	});

	test('opening a different call replaces the one showing', () => {
		state().open({ callId: 'call1', url: 'https://open.rocket.chat/conference/call1' });

		state().open({ callId: 'call2', url: 'https://open.rocket.chat/conference/call2' });

		expect(state().callId).toEqual('call2');
		expect(state().url).toEqual('https://open.rocket.chat/conference/call2');
	});

	test('joining the assigned call keeps the room preflight page instead of reloading it', () => {
		state().open({ callId: 'new:GENERAL', url: 'https://open.rocket.chat/conference/new?rid=GENERAL' });

		state().open({ callId: 'call1', url: 'https://open.rocket.chat/conference/call1', rid: 'GENERAL' });

		expect(state().callId).toEqual('call1');
		expect(state().url).toEqual('https://open.rocket.chat/conference/new?rid=GENERAL');
		expect(state().expanded).toBe(true);
	});

	test('a call from another room does not inherit the preflight page', () => {
		state().open({ callId: 'new:GENERAL', url: 'https://open.rocket.chat/conference/new?rid=GENERAL' });

		state().open({ callId: 'call1', url: 'https://open.rocket.chat/conference/call1', rid: 'other-room' });

		expect(state().callId).toEqual('call1');
		expect(state().url).toEqual('https://open.rocket.chat/conference/call1');
	});

	test('a call with no room to correlate does not inherit the preflight page', () => {
		state().open({ callId: 'new:GENERAL', url: 'https://open.rocket.chat/conference/new?rid=GENERAL' });

		state().open({ callId: 'call1', url: 'https://open.rocket.chat/conference/call1' });

		expect(state().callId).toEqual('call1');
		expect(state().url).toEqual('https://open.rocket.chat/conference/call1');
	});

	test('expanding with no call does nothing', () => {
		state().expand();

		expect(state().expanded).toBe(false);
	});

	test('same call id on another server replaces the url', () => {
		state().open({ callId: 'call1', url: 'https://a.rocket.chat/conference/call1', server: 'https://a.rocket.chat' });

		state().open({ callId: 'call1', url: 'https://b.rocket.chat/conference/call1', server: 'https://b.rocket.chat' });

		expect(state().url).toEqual('https://b.rocket.chat/conference/call1');
		expect(state().server).toEqual('https://b.rocket.chat');
	});

	test('preflight only matches on the same server', () => {
		state().open({
			callId: 'new:GENERAL',
			url: 'https://a.rocket.chat/conference/new?rid=GENERAL',
			server: 'https://a.rocket.chat'
		});

		state().open({
			callId: 'call1',
			url: 'https://b.rocket.chat/conference/call1',
			rid: 'GENERAL',
			server: 'https://b.rocket.chat'
		});

		expect(state().url).toEqual('https://b.rocket.chat/conference/call1');
	});
});
