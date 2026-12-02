const path = require('path');

const repo = path.resolve(__dirname, '../../../..');
const babelJest = require(require.resolve('babel-jest', { paths: [repo] }));
const mutations = require(process.env.CO_MUTATIONS_FILE ? path.resolve(process.env.CO_MUTATIONS_FILE) : './mutations');

const activeMutation = process.env.CO_MUTANT ? mutations[process.env.CO_MUTANT] : undefined;

if (process.env.CO_MUTANT && !activeMutation) {
	throw new Error(`MUTANT_UNKNOWN ${process.env.CO_MUTANT}`);
}

const mutate = (source, filename) => {
	if (!activeMutation || !filename.endsWith(path.join(...activeMutation.file.split('/')))) {
		return source;
	}
	if (!source.includes(activeMutation.from)) {
		throw new Error(`MUTANT_STALE ${process.env.CO_MUTANT}`);
	}
	return source.replace(activeMutation.from, activeMutation.to);
};

const babelTransformers = new Map();
const babelTransformerFor = options => {
	const key = JSON.stringify(options);
	if (!babelTransformers.has(key)) {
		babelTransformers.set(key, (babelJest.default ?? babelJest).createTransformer(options));
	}
	return babelTransformers.get(key);
};

module.exports = {
	process(source, filename, options) {
		return babelTransformerFor(options.transformerConfig).process(mutate(source, filename), filename, options);
	},
	getCacheKey(source, filename, options) {
		const babelKey = babelTransformerFor(options.transformerConfig).getCacheKey(mutate(source, filename), filename, options);
		return `${babelKey}:${process.env.CO_MUTANT ?? 'none'}`;
	}
};
