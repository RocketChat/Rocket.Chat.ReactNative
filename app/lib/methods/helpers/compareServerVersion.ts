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
	if (!currentServerVersion) {
		return false;
	}

	const coercedCurrent = coerce(currentServerVersion);
	const coercedTarget = coerce(versionToCompare);
	if (!coercedCurrent || !coercedTarget) {
		return false;
	}

	return methods[method](coercedCurrent, coercedTarget);
};
