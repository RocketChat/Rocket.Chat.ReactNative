import bugsnag from '@bugsnag/react-native';

import { logEvent } from '..';
import { getEventName } from '../getEventName';

jest.mock('@react-native-firebase/analytics', () => ({ getAnalytics: () => ({ logEvent: () => Promise.resolve() }) }));

describe('logEvent', () => {
	beforeEach(() => {
		jest.restoreAllMocks();
		jest.spyOn(bugsnag, 'leaveBreadcrumb');
	});

	it('reports the event registered under a computed key', () => {
		logEvent(getEventName('SIDEBAR_GO_PROFILE'));

		expect(bugsnag.leaveBreadcrumb).toHaveBeenCalledWith('sidebar_go_profile', undefined);
	});

	it('reports nothing for a key without a registered event', () => {
		logEvent(getEventName('SIDEBAR_GO_ACCESSIBILITY'));

		expect(bugsnag.leaveBreadcrumb).not.toHaveBeenCalled();
	});
});
