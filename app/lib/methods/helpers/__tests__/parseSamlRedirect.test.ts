import { parseSamlRedirect } from '../parseSamlRedirect';

describe('parseSamlRedirect', () => {
	it('returns a saml match when authType is saml and the URL has saml_idp_credentialToken', () => {
		expect(parseSamlRedirect('https://server.example/_saml/callback?saml_idp_credentialToken=abc123', 'saml')).toEqual({
			kind: 'saml',
			payload: { credentialToken: 'abc123', saml: true }
		});
	});

	it('returns null when authType is saml but the URL has no saml_idp_credentialToken', () => {
		expect(parseSamlRedirect('https://server.example/login', 'saml')).toBeNull();
	});

	it('returns null when authType is saml and the URL only has a CAS-style ticket', () => {
		expect(parseSamlRedirect('https://server.example/_cas/callback?ticket=ST-123', 'saml')).toBeNull();
	});

	it('returns null for a CAS ticket URL when authType is cas', () => {
		expect(parseSamlRedirect('https://server.example/_cas/sso-token?ticket=ST-123', 'cas')).toBeNull();
	});

	it('returns null for oauth', () => {
		expect(parseSamlRedirect('https://server.example/_saml/callback?saml_idp_credentialToken=abc', 'oauth')).toBeNull();
	});
});
