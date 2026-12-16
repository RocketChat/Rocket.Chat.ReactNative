const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const outputPath = path.join(__dirname, '..', 'app', 'views', 'OpenSourceLibrariesView', 'openSourceLibraries.json');
const isCheck = process.argv.includes('--check');

const readLicensesByType = () => {
	const output = execFileSync('pnpm', ['licenses', 'list', '--prod', '--json'], {
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024
	});
	return JSON.parse(output);
};

const projectUrl = (name, homepage) => {
	if (typeof homepage === 'string' && /^https?:\/\//.test(homepage)) {
		return homepage;
	}
	return `https://www.npmjs.com/package/${name}`;
};

const readPlatformSpecificPackageNames = () => {
	const lockfile = fs.readFileSync(path.join(__dirname, '..', 'pnpm-lock.yaml'), 'utf8');
	const packagesSection = lockfile.split(/^packages:$/m)[1].split(/^snapshots:$/m)[0];
	const platformSpecificNames = new Set();
	for (const entry of packagesSection.split(/\n(?=  \S)/)) {
		if (/^    (os|cpu):/m.test(entry)) {
			platformSpecificNames.add(entry.trim().match(/^'?(@?[^@\s']+)@/)[1]);
		}
	}
	return platformSpecificNames;
};

const buildLibraries = (licensesByType, platformSpecificNames) =>
	Object.entries(licensesByType)
		.flatMap(([license, packages]) =>
			packages
				.filter(({ name }) => !platformSpecificNames.has(name))
				.map(({ name, versions, homepage }) => ({
					name,
					version: [...versions].sort().join(', '),
					license,
					url: projectUrl(name, homepage)
				}))
		)
		.sort((a, b) => a.name.localeCompare(b.name, 'en'));

const serialized = `${JSON.stringify(buildLibraries(readLicensesByType(), readPlatformSpecificPackageNames()), null, '\t')}\n`;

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
