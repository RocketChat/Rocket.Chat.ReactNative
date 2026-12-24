import { coerce, gt, gte, lt, lte } from 'semver';

const methods = {
	lowerThan: lt,
	lowerThanOrEqualTo: lte,
	greaterThan: gt,
	greaterThanOrEqualTo: gte
};

export const compareServerVersion = (
	currentServerVersion: string | null | undefined,
	method: keyof typeof methods,
	versionToCompare: string
): boolean => {
	const coercedServerVersion = coerce(currentServerVersion);
	return coercedServerVersion !== null && methods[method](coercedServerVersion, versionToCompare);
};