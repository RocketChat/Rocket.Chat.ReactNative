import { type ReactElement } from 'react';

import { type IServices } from '~/selectors/login';
import { type TIconsName } from '../CustomIcon';

type TAuthType = 'oauth' | 'oauth_custom' | 'saml' | 'cas' | 'apple' | 'not_supported';

type TServiceName = 'facebook' | 'github' | 'gitlab' | 'google' | 'linkedin' | 'meteor-developer' | 'twitter' | 'wordpress';
export interface IOpenSSOWebView {
	url: string;
	ssoToken: string;
	authType: 'saml' | 'cas';
}

export interface IItemService {
	_id: string;
	name: TServiceName;
	service: string;
	authType: TAuthType;
	buttonColor: string;
	buttonLabelColor: string;
	clientConfig: { provider: string };
	serverURL: string;
	authorizePath: string;
	clientId: string;
	scope: string;
	hideButtonOnMobile?: boolean;
}

export interface IServiceLogin {
	service: IItemService;
	server: string;
	urlOption?: string;
}

export interface IOauthProvider {
	[key: string]: ({ service, server }: IServiceLogin) => void;
	facebook: ({ service, server }: IServiceLogin) => void;
	github: ({ service, server }: IServiceLogin) => void;
	gitlab: ({ service, server }: IServiceLogin) => void;
	google: ({ service, server }: IServiceLogin) => void;
	linkedin: ({ service, server }: IServiceLogin) => void;
	'meteor-developer': ({ service, server }: IServiceLogin) => void;
	twitter: ({ service, server }: IServiceLogin) => void;
	wordpress: ({ service, server }: IServiceLogin) => void;
}

export interface IServiceList {
	services: IServices;
	CAS_enabled: boolean;
	CAS_login_url: string;
	Gitlab_URL: string;
	server: string;
	collapsed: boolean;
}

export interface IServicesSeparator {
	totalServices: number;
	separator: boolean;
	collapsible: boolean;
	collapsed: boolean;
	onPress(): void;
}

export interface IButtonService {
	name: string;
	authType: TAuthType;
	onPress: () => void;
	backgroundColor: string;
	buttonText: ReactElement;
	icon: TIconsName;
	accessibilityLabel?: string;
}
