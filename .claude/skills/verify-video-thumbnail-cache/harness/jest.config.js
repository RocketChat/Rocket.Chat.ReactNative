const os = require('os');
const path = require('path');

const repo = path.resolve(__dirname, '../../../..');
const repoConfig = require(path.join(repo, 'jest.config.js'));

module.exports = {
	...repoConfig,
	rootDir: repo,
	roots: [__dirname, repo],
	testMatch: [path.join(__dirname, '*.conform.ts')],
	cacheDirectory: path.join(os.tmpdir(), 'verify-video-thumbnail-cache-jest')
};
