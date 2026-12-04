import { useEffect, useState } from 'react';

import { type TUploadModel } from '~/definitions/IUpload';

const readStatus = (upload: TUploadModel) => ({ progress: upload.progress ?? 0, error: !!upload.error });

export const useUploadStatus = (upload: TUploadModel) => {
	const [status, setStatus] = useState(() => readStatus(upload));

	useEffect(() => {
		const subscription = upload.observe().subscribe(record => setStatus(readStatus(record as TUploadModel)));
		return () => subscription.unsubscribe();
	}, [upload]);

	return status;
};
