const os = require('os');
const path = require('path');

const repo = path.resolve(__dirname, '../../../..');
const repoConfig = require(path.join(repo, 'jest.config.js'));

module.exports = {
	...repoConfig,
	rootDir: repo,
	roots: [__dirname, repo],
	testMatch: [path.join(__dirname, '*.verify.ts')],
	maxWorkers: 1,
	cacheDirectory: process.env.VERIFY_JEST_CACHE ?? path.join(os.tmpdir(), 'verify-load-more-after-clear-cache-jest')
};
