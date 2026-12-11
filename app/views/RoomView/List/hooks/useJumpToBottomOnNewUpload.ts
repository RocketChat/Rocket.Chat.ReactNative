import { useEffect, useRef } from 'react';

export const useJumpToBottomOnNewUpload = ({
	isLoaded,
	uploadsById,
	jumpToBottom
}: {
	isLoaded: boolean;
	uploadsById: ReadonlyMap<string, unknown>;
	jumpToBottom: () => void;
}) => {
	const knownUploadIds = useRef<Set<string> | null>(null);

	useEffect(() => {
		if (!isLoaded) {
			return;
		}
		const previous = knownUploadIds.current;
		const uploadIds = [...uploadsById.keys()];
		knownUploadIds.current = new Set(uploadIds);
		if (previous && uploadIds.some(id => !previous.has(id))) {
			jumpToBottom();
		}
	}, [isLoaded, uploadsById, jumpToBottom]);
};
