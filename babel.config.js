const getAliasConfig = require('./config/import-aliases');

/** @type {import('react-native-worklets/plugin').PluginOptions} */
const workletsPluginOptions = {
	bundleMode: true,
	importForwarding: { moduleNames: ['@rocket.chat/message-parser', 'whatwg-url-without-unicode'] }
};

module.exports = {
	presets: [['babel-preset-expo', { worklets: false, reanimated: false }]],
	overrides: [
		{
			test: /[\\/]app[\\/]lib[\\/]database[\\/]model[\\/].*\.ts$/,
			plugins: [['@babel/plugin-transform-typescript', { allowDeclareFields: true }]]
		},
		{
			plugins: [
				['module-resolver', { alias: getAliasConfig().babel }],
				['@babel/plugin-proposal-decorators', { legacy: true }],
				'@babel/plugin-transform-named-capturing-groups-regex',
				['transform-inline-environment-variables', { include: ['APPDUCT_ENABLED', 'RUNNING_E2E_TESTS', 'USE_STORYBOOK'] }],
				['react-native-worklets/plugin', workletsPluginOptions]
			],
			env: {
				test: {
					plugins: [['react-native-worklets/plugin', { ...workletsPluginOptions, bundleMode: false }]]
				},
				production: {
					plugins: ['transform-remove-console']
				}
			}
		},
		{
			// Babel merges an override's plugins with the root list instead of replacing them,
			// so the compiler must live here with `exclude` to stay out of jest setup and tests.
			exclude: /(jest\.setup\.js|\.(test|spec)\.(js|jsx|ts|tsx))$/,
			plugins: [
				[
					'babel-plugin-react-compiler',
					{
						compilationMode: 'infer'
					}
				]
			]
		}
	]
};
