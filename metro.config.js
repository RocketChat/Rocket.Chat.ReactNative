const path = require('path');
const withStorybook = require('@storybook/react-native/metro/withStorybook');

const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const { wrapWithReanimatedMetroConfig } = require('react-native-reanimated/metro-config');
const { getBundleModeMetroConfig } = require('react-native-worklets/bundleMode');

const defaultConfig = getDefaultConfig(__dirname);

// https://github.com/expo/expo/blob/main/packages/%40expo/cli/src/start/server/metro/withMetroMultiPlatform.ts
const expoFetchStreamsPolyfill = require.resolve('expo/virtual/streams.js');

const sourceExts = [...defaultConfig.resolver.sourceExts, 'mjs'];

const config = {
	transformer: {
		unstable_allowRequireContext: true
	},
	resolver: {
		// When running E2E tests, prioritize .mock.ts files for app code
		sourceExts: process.env.RUNNING_E2E_TESTS === 'true' ? ['mock.ts', ...sourceExts] : sourceExts,
		resolveRequest: (context, moduleName, platform) => {
			if (
				/[/\\]node_modules[/\\](?:@hpke[/\\]|mlkem[/\\])/.test(context.originModulePath) &&
				(moduleName === 'crypto' || moduleName === 'node:crypto')
			) {
				return { type: 'empty' };
			}
			return context.resolveRequest(context, moduleName, platform);
		}
	},
	serializer: {
		getPolyfills: options => [...defaultConfig.serializer.getPolyfills(options), expoFetchStreamsPolyfill]
	}
};

const finalConfig = getBundleModeMetroConfig(wrapWithReanimatedMetroConfig(mergeConfig(defaultConfig, config)));

const storybookOptions = {
	// set to false to disable storybook specific settings
	// you can use a env variable to toggle this
	enabled: process.env.USE_STORYBOOK === 'true',
	// path to your storybook config folder
	configPath: path.resolve(__dirname, './.rnstorybook'),
	// set this to true to remove storybook from the bundle when disabled
	onDisabledRemoveStorybook: true
};

module.exports = withStorybook(finalConfig, storybookOptions);
