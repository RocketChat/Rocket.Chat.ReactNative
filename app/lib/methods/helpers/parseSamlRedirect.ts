import parse from 'url-parse';

import { type ICredentialsSamlAPI } from '~/definitions/ILoginCredentials';

export type SamlRedirect = { kind: 'saml'; payload: ICredentialsSamlAPI } | null;

export const parseSamlRedirect = (url: string, authType: string): SamlRedirect => {
	const samlCredentialToken = parse(url, true).query?.saml_idp_credentialToken;
	if (authType === 'saml' && samlCredentialToken) {
		return { kind: 'saml', payload: { credentialToken: samlCredentialToken, saml: true } };
	}
	return null;
};
