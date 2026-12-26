export const getFilenameFromUri = (uri?: string): string | undefined => {
	if (!uri) {
		return undefined;
	}
	const [path] = uri.split('?', 1);
	const basename = path.substring(path.lastIndexOf('/') + 1);
	try {
		return decodeURIComponent(basename);
	} catch {
		return basename;
	}
};
