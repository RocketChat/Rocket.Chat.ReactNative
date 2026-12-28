const fs = require('fs');
const path = require('path');
const semver = require('semver');

const rootDirectory = path.join(__dirname, '..');
const outputPath = path.join(rootDirectory, 'app', 'views', 'OpenSourceLibrariesView', 'openSourceLibraries.json');
const isCheck = process.argv.includes('--check');

const readManifest = packageDirectory => JSON.parse(fs.readFileSync(path.join(packageDirectory, 'package.json'), 'utf8'));

const isInsideRepository = directory => {
	const relativePath = path.relative(rootDirectory, directory);
	return !relativePath.startsWith('..') && !path.isAbsolute(relativePath);
};

const resolvePackageDirectory = (name, fromDirectory) => {
	for (let directory = fromDirectory; isInsideRepository(directory); directory = path.dirname(directory)) {
		const candidate = path.join(directory, 'node_modules', name);
		if (fs.existsSync(path.join(candidate, 'package.json'))) {
			return candidate;
		}
	}
	return null;
};

const licenseOf = manifest => {
	if (typeof manifest.license === 'string') {
		return manifest.license;
	}
	if (manifest.license?.type) {
		return manifest.license.type;
	}
	if (Array.isArray(manifest.licenses) && manifest.licenses.length) {
		return manifest.licenses.map(license => license.type ?? license).join(' OR ');
	}
	return 'Unknown';
};

const toHttpsUrl = url => {
	const normalized = url
		.replace(/^git\+/, '')
		.replace(/^(git|ssh):\/\/(git@)?github\.com:\d+\//, 'https://github.com/')
		.replace(/^(git|ssh):\/\/(git@)?github\.com:/, 'https://github.com/')
		.replace(/^git:\/\//, 'https://')
		.replace(/^(ssh:\/\/)?git@github\.com[:/]/, 'https://github.com/')
		.replace(/^ssh:\/\/github\.com\//, 'https://github.com/')
		.replace(/^github:/, 'https://github.com/')
		.replace(/\.git(#.*)?$/, '');
	if (/^https?:\/\//.test(normalized)) {
		return URL.canParse(normalized) ? normalized : null;
	}
	if (/^[\w.-]+\/[\w.-]+$/.test(normalized)) {
		return `https://github.com/${normalized}`;
	}
	return null;
};

const projectUrlOf = manifest => {
	const repositoryUrl = typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url;
	for (const candidate of [manifest.homepage, repositoryUrl]) {
		const url = typeof candidate === 'string' ? toHttpsUrl(candidate) : null;
		if (url) {
			return url;
		}
	}
	return `https://www.npmjs.com/package/${manifest.name}`;
};

const isPlatformSpecific = manifest => Boolean(manifest.os || manifest.cpu);

const collectRuntimePackages = () => {
	const packagesByName = new Map();
	const visitedDirectories = new Set();
	const pending = Object.keys(readManifest(rootDirectory).dependencies).map(name => ({ name, fromDirectory: rootDirectory }));

	while (pending.length) {
		const { name, fromDirectory } = pending.pop();
		const packageDirectory = resolvePackageDirectory(name, fromDirectory);
		if (!packageDirectory) {
			continue;
		}
		const realPackageDirectory = fs.realpathSync(packageDirectory);
		if (visitedDirectories.has(realPackageDirectory)) {
			continue;
		}
		visitedDirectories.add(realPackageDirectory);
		const manifest = readManifest(packageDirectory);
		if (isPlatformSpecific(manifest)) {
			continue;
		}

		const library = packagesByName.get(manifest.name) ?? { versions: new Set(), licenses: new Set(), newestVersion: null, url: null };
		library.versions.add(manifest.version);
		if (!library.newestVersion || semver.gt(manifest.version, library.newestVersion)) {
			library.newestVersion = manifest.version;
			library.url = projectUrlOf(manifest);
		}
		library.licenses.add(licenseOf(manifest));
		packagesByName.set(manifest.name, library);

		const dependencyNames = [manifest.dependencies, manifest.optionalDependencies, manifest.peerDependencies].flatMap(dependencies =>
			Object.keys(dependencies ?? {})
		);
		for (const dependencyName of dependencyNames) {
			pending.push({ name: dependencyName, fromDirectory: packageDirectory });
		}
	}
	return packagesByName;
};

const compareStrings = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const buildLibraries = packagesByName =>
	[...packagesByName.entries()]
		.sort(([a], [b]) => compareStrings(a, b))
		.map(([name, { versions, licenses, url }]) => ({
			name,
			version: [...versions].sort(semver.compare).join(', '),
			license: [...licenses].sort(compareStrings).join(', '),
			url
		}));

const serialized = `${JSON.stringify(buildLibraries(collectRuntimePackages()), null, '\t')}\n`;

if (isCheck) {
	const committed = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : '';
	if (committed !== serialized) {
		console.error(`${path.relative(process.cwd(), outputPath)} is stale. Run: pnpm generate-open-source-libraries`);
		process.exit(1);
	}
	console.log('Open source libraries list is up to date.');
} else {
	fs.writeFileSync(outputPath, serialized);
	console.log(`Wrote ${path.relative(process.cwd(), outputPath)}`);
}
