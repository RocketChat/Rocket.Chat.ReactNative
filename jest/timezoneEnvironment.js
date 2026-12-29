const NativeEnvironment = require('jest-expo/src/preset/nativeEnvironment');

// Runs a test file in the time zone given by `@jest-environment-options {"timezone": "<IANA zone>"}`.
class TimezoneEnvironment extends NativeEnvironment {
	constructor(config, context) {
		super(config, context);
		this.timezone = config.projectConfig.testEnvironmentOptions?.timezone;
	}

	async setup() {
		this.previousTimezone = process.env.TZ;
		if (this.timezone) {
			process.env.TZ = this.timezone;
		}
		await super.setup();
	}

	async teardown() {
		if (this.previousTimezone === undefined) {
			delete process.env.TZ;
		} else {
			process.env.TZ = this.previousTimezone;
		}
		await super.teardown();
	}
}

module.exports = TimezoneEnvironment;
