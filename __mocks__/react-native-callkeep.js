export default {
	setup: jest.fn(),
	canMakeMultipleCalls: jest.fn(),
	displayIncomingCall: jest.fn(),
	endCall: jest.fn(),
	setCurrentCallActive: jest.fn(),
	setAvailable: jest.fn(),
	getCalls: jest.fn(() => Promise.resolve([])),
	addEventListener: jest.fn((event, callback) => ({
		remove: jest.fn()
	}))
};
