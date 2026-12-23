const NativeEnvironment = require('jest-expo/src/preset/nativeEnvironment');

module.exports = class TimeZoneEnvironment extends NativeEnvironment {
	constructor(config, context) {
		super(config, context);
		this.timeZone = config.projectConfig.testEnvironmentOptions.timeZone;
	}

	async setup() {
		this.previousTimeZone = process.env.TZ;
		process.env.TZ = this.timeZone;
		await super.setup();
	}

	async teardown() {
		await super.teardown();
		process.env.TZ = this.previousTimeZone;
	}
};
