const fs = require('fs');
const { SourceSkips } = require('@expo/fingerprint');

const { patchFilesFor } = require('./.github/scripts/platform-patches');
const { codegenConfig, reanimated } = require('./package.json');
const expoModulesAutolinking = require('expo-modules-autolinking/package.json');

const platform = process.env.FINGERPRINT_PLATFORM;

const ANDROID_RESOURCE_ASSET_PATTERN = /\.(png|jpe?g|gif|webp|mp3|wav)$/;
const androidResourceAssetFiles = () =>
	fs
		.readdirSync('app', { recursive: true })
		.filter(filePath => ANDROID_RESOURCE_ASSET_PATTERN.test(filePath))
		.sort()
		.map(filePath => `app/${filePath}`);

const GIT_HOSTED_TARBALL_PATTERN = /codeload\.github\.com\/[\w.-]+\/[\w.-]+\/tar\.gz\/[0-9a-f]{40}/g;
const gitHostedDependencyTarballs = () =>
	[...new Set(fs.readFileSync('pnpm-lock.yaml', 'utf8').match(GIT_HOSTED_TARBALL_PATTERN) ?? [])].sort();

/** @type {import('@expo/fingerprint').Config} */
module.exports = {
	sourceSkips: SourceSkips.ExpoConfigVersions | SourceSkips.PackageJsonScriptsAll | SourceSkips.GitIgnore,
	ignorePaths: ['patches/**/*', 'android/fastlane/**/*', 'ios/fastlane/**/*'],
	extraSources: [
		...patchFilesFor('patches', platform).map(filePath => ({
			type: 'contents',
			id: filePath,
			contents: fs.readFileSync(filePath, 'utf8'),
			reasons: ['patch']
		})),
		{ type: 'dir', filePath: codegenConfig.jsSrcsDir.replace(/^\.\//, ''), reasons: ['codegenSpecs'] },
		{ type: 'contents', id: 'codegenConfig', contents: JSON.stringify(codegenConfig), reasons: ['codegenConfig'] },
		{ type: 'contents', id: 'reanimatedConfig', contents: JSON.stringify(reanimated), reasons: ['reanimatedConfig'] },
		...(platform === 'ios' ? [] : androidResourceAssetFiles()).map(filePath => ({
			type: 'file',
			filePath,
			reasons: ['androidResourceAsset']
		})),
		{
			type: 'contents',
			id: 'gitHostedDependencies',
			contents: JSON.stringify(gitHostedDependencyTarballs()),
			reasons: ['gitHostedDependencies']
		},
		{
			type: 'contents',
			id: 'expoModulesAutolinkingVersion',
			contents: expoModulesAutolinking.version,
			reasons: ['expoModulesAutolinking']
		}
	]
};
