export type MethodEndpoints = {
	'method.call/:method': {
		POST: (params: { message: string }) => { message: string };
	};
	'method.callAnon/:method': {
		POST: (params: { message: string }) => { message: string };
	};
};
