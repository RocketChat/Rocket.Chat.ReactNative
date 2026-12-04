import { useEffect, useState } from 'react';
import { Q } from '@nozbe/watermelondb';

import { type TUploadModel } from '~/definitions/IUpload';
import database from '~/lib/database';
import log from '~/lib/methods/helpers/log';
import { markStaleUploadsAsError } from '~/lib/methods/sendFileMessage/utils';

const byNewestFirst = (a: TUploadModel, b: TUploadModel) => (b.ts?.getTime() ?? 0) - (a.ts?.getTime() ?? 0);

const buildThreadClause = (tmid: string | undefined, showMessageInMainThread: boolean): Q.Clause[] => {
	if (tmid) {
		return [Q.where('tmid', tmid)];
	}
	return showMessageInMainThread ? [] : [Q.where('tmid', null)];
};

export const useUploads = ({
	rid,
	tmid,
	showMessageInMainThread
}: {
	rid: string;
	tmid?: string;
	showMessageInMainThread: boolean;
}): TUploadModel[] | null => {
	const [uploads, setUploads] = useState<TUploadModel[] | null>(null);

	useEffect(() => {
		if (!rid) {
			return;
		}
		let checkedStaleUploads = false;
		const subscription = database.active
			.get('uploads')
			.query(Q.where('rid', rid), ...buildThreadClause(tmid, showMessageInMainThread))
			.observeWithColumns(['error'])
			.subscribe(records => {
				const uploadRecords = records as TUploadModel[];
				if (!checkedStaleUploads) {
					checkedStaleUploads = true;
					markStaleUploadsAsError(uploadRecords, rid).catch(log);
				}
				setUploads([...uploadRecords].sort(byNewestFirst));
			});
		return () => subscription.unsubscribe();
	}, [rid, tmid, showMessageInMainThread]);

	return uploads;
};
