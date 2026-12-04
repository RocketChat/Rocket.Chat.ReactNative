import { Linking } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import type { ReactNode } from 'react';

import { generateSnapshots } from '~/.rnstorybook/generateSnapshots';
import * as stories from './LoginServices.stories';
import LoginServices from './index';
import { createMockedStore } from '~/reducers/mockedStore';
import { setLoginServices } from '~/actions/login';
import { selectServerRequest } from '~/actions/server';
import { type IServices } from '~/selectors/login';
import { type IItemService } from './interfaces';

jest.mock('~/lib/services/connect', () => ({}));

generateSnapshots(stories);

jest.mock('./serviceLogin', () => ({}));

jest.mock('react-native/Libraries/Linking/Linking', () => {
	const linking = { openURL: jest.fn() };

	return { ...linking, default: linking };
});

const SERVER = 'https://demo.rocket.chat';

const makeService = (overrides: Partial<IItemService> = {}): IItemService =>
	({
		_id: 'github',

		name: 'github',
		service: '',
		authType: 'oauth',
		buttonColor: '',
		buttonLabelColor: '',
		clientConfig: { provider: '' },
		serverURL: '',
		authorizePath: '',
		clientId: 'client-123',
		scope: '',
		...overrides
	}) as IItemService;

const buildServices = (count: number, extra: Partial<IItemService> = {}): IServices => {
	const names = ['github', 'gitlab', 'google', 'facebook', 'linkedin', 'twitter', 'wordpress'] as const;
	return Object.fromEntries(
		names.slice(0, count).map(name => [name, makeService({ _id: name, name: name as any, ...extra })])
	) as unknown as IServices;
};

const Wrapper = ({ children, store }: { children: ReactNode; store: ReturnType<typeof createMockedStore> }) => (
	<Provider store={store}>{children}</Provider>
);

describe('LoginServices', () => {
	it('does not show expand/collapse button when services <= 3', () => {
		const store = createMockedStore();
		store.dispatch(setLoginServices(buildServices(2)));
		render(
			<Wrapper store={store}>
				<LoginServices separator />
			</Wrapper>
		);
		expect(screen.queryByText('More options')).toBeNull();
	});

	it('shows expand/collapse button when separator=true and > 3 services, does not show all services', () => {
		const store = createMockedStore();
		store.dispatch(setLoginServices(buildServices(5)));
		render(
			<Wrapper store={store}>
				<LoginServices separator />
			</Wrapper>
		);
		expect(screen.queryByText('Continue with Facebook')).toBeNull();
		expect(screen.queryByText('Continue with Linkedin')).toBeNull();
		expect(screen.getByText('More options')).toBeTruthy();
	});

	it('uncollapses and shows all services', () => {
		const store = createMockedStore();
		store.dispatch(setLoginServices(buildServices(5)));
		render(
			<Wrapper store={store}>
				<LoginServices separator />
			</Wrapper>
		);
		expect(screen.queryByText('Continue with Facebook')).toBeNull();
		expect(screen.queryByText('Continue with Linkedin')).toBeNull();
		expect(screen.getByText('More options')).toBeTruthy();

		fireEvent.press(screen.getByText('More options'));

		expect(screen.getByText('Continue with Facebook')).toBeTruthy();
		expect(screen.getByText('Continue with Linkedin')).toBeTruthy();
	});

	it('filters out services with hideButtonOnMobile=true and shows Login on web button', () => {
		const store = createMockedStore();
		const services = {
			...buildServices(2),
			hidden: makeService({ _id: 'hidden', name: 'facebook' as any, hideButtonOnMobile: true })
		} as unknown as IServices;
		store.dispatch(setLoginServices(services));
		render(
			<Wrapper store={store}>
				<LoginServices separator />
			</Wrapper>
		);

		expect(screen.queryByText('Continue with Facebook')).toBeNull();
		expect(screen.queryByText('More options')).toBeNull();
		expect(screen.getByText('Login on web')).toBeTruthy();
	});

	it('shows only Login on web when the sole service is not supported natively', () => {
		const store = createMockedStore();
		const services = {
			Nextcloud: makeService({
				_id: 'nextcloud',
				name: 'Nextcloud' as any,
				service: 'nextcloud',
				authType: 'not_supported',
				hideButtonOnMobile: true
			})
		} as unknown as IServices;
		store.dispatch(setLoginServices(services));
		render(
			<Wrapper store={store}>
				<LoginServices separator />
			</Wrapper>
		);

		expect(screen.getByText('Login on web')).toBeTruthy();
		expect(screen.queryByText(/Nextcloud/)).toBeNull();
		expect(screen.queryByText('More options')).toBeNull();
	});

	it('shows native buttons and Login on web when a service is not supported natively', () => {
		const store = createMockedStore();
		const services = {
			...buildServices(2),
			drupal: makeService({
				_id: 'drupal',
				name: 'drupal' as any,
				service: 'drupal',
				authType: 'not_supported',
				hideButtonOnMobile: true
			})
		} as unknown as IServices;
		store.dispatch(setLoginServices(services));
		render(
			<Wrapper store={store}>
				<LoginServices separator />
			</Wrapper>
		);

		expect(screen.getByText('Login on web')).toBeTruthy();
		expect(screen.getByText('Continue with Github')).toBeTruthy();
		expect(screen.getByText('Continue with Gitlab')).toBeTruthy();
		expect(screen.queryByText(/drupal/i)).toBeNull();
	});

	it('keeps the collapsed list at three rows when Login on web shows above native buttons', () => {
		const store = createMockedStore();
		const services = {
			...buildServices(4),
			drupal: makeService({
				_id: 'drupal',
				name: 'drupal' as any,
				service: 'drupal',
				authType: 'not_supported',
				hideButtonOnMobile: true
			})
		} as unknown as IServices;
		store.dispatch(setLoginServices(services));
		render(
			<Wrapper store={store}>
				<LoginServices separator />
			</Wrapper>
		);

		expect(screen.getByText('Login on web')).toBeTruthy();
		expect(screen.getByText('Continue with Github')).toBeTruthy();
		expect(screen.getByText('Continue with Gitlab')).toBeTruthy();
		expect(screen.queryByText('Continue with Google')).toBeNull();

		fireEvent.press(screen.getByText('More options'));

		expect(screen.getByText('Continue with Google')).toBeTruthy();
		expect(screen.getByText('Continue with Facebook')).toBeTruthy();
	});

	it('shows every native button next to Login on web when the list does not collapse', () => {
		const store = createMockedStore();
		const services = {
			...buildServices(3),
			drupal: makeService({
				_id: 'drupal',
				name: 'drupal' as any,
				service: 'drupal',
				authType: 'not_supported',
				hideButtonOnMobile: true
			})
		} as unknown as IServices;
		store.dispatch(setLoginServices(services));
		render(
			<Wrapper store={store}>
				<LoginServices separator={false} />
			</Wrapper>
		);

		expect(screen.getByText('Login on web')).toBeTruthy();
		expect(screen.getByText('Continue with Github')).toBeTruthy();
		expect(screen.getByText('Continue with Gitlab')).toBeTruthy();
		expect(screen.getByText('Continue with Google')).toBeTruthy();
		expect(screen.queryByText('More options')).toBeNull();
	});

	it('does not show Login_on_web button when no services are hidden', () => {
		const store = createMockedStore();
		store.dispatch(setLoginServices(buildServices(2)));
		render(
			<Wrapper store={store}>
				<LoginServices separator={false} />
			</Wrapper>
		);
		expect(screen.queryByText('Login on web')).toBeNull();
	});

	it('opens Login on web URL when button is pressed', () => {
		const store = createMockedStore();
		const services = {
			...buildServices(2),
			hidden: makeService({ _id: 'hidden', name: 'facebook' as any, hideButtonOnMobile: true })
		} as unknown as IServices;
		store.dispatch(setLoginServices(services));
		store.dispatch(selectServerRequest(SERVER, '6.0.0'));
		render(
			<Wrapper store={store}>
				<LoginServices separator />
			</Wrapper>
		);

		fireEvent.press(screen.getByText('Login on web'));
		expect(Linking.openURL).toHaveBeenCalledWith(`${SERVER}/home?loginClient=mobile`);
	});
});
