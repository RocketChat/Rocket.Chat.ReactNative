import { useEffect, useMemo } from 'react';
import { Q } from '@nozbe/watermelondb';
import { shallowEqual } from 'react-redux';

import { type IUserMessage, type TAnyMessageModel } from '~/definitions/IMessage';
import { type TUploadModel } from '~/definitions/IUpload';
import database from '~/lib/database';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useObservable } from '~/lib/hooks/useObservable';
import log from '~/lib/methods/helpers/log';
import { markStaleUploadsAsError } from '~/lib/methods/sendFileMessage/utils';
import { getUserSelector } from '~/selectors/login';
import { type IPendingMessages } from '../mergePendingMessages';
import { uploadToTempMessage } from '../uploadToTempMessage';

const NO_PENDING_MESSAGES: IPendingMessages = { sending: [], failed: [] };
const NO_UPLOADS = new Map<string, TUploadModel>();

const queryRoomUploads = (rid: string, tmid: string | undefined) =>
	database.active.get('uploads').query(Q.where('rid', rid), Q.where('tmid', tmid ?? null), Q.sortBy('ts', Q.desc));

const useUploadAuthor = (): IUserMessage =>
	useAppSelector(state => {
		const { id, username, name } = getUserSelector(state);
		return { _id: id, username, name };
	}, shallowEqual);

const useMarkStaleUploads = (rid: string) => {
	useEffect(() => {
		database.active
			.get('uploads')
			.query(Q.where('rid', rid))
			.fetch()
			.then(uploads => markStaleUploadsAsError(uploads as TUploadModel[], rid))
			.catch(log);
	}, [rid]);
};

const toPendingMessages = (uploads: TUploadModel[], author: IUserMessage): IPendingMessages =>
	uploads.reduce<IPendingMessages>(
		(pending, upload) => {
			const message: TAnyMessageModel = uploadToTempMessage(upload, author);
			(upload.error ? pending.failed : pending.sending).push(message);
			return pending;
		},
		{ sending: [], failed: [] }
	);

export const usePendingUploads = ({ rid, tmid }: { rid: string; tmid?: string }) => {
	useMarkStaleUploads(rid);
	const observable = useMemo(() => queryRoomUploads(rid, tmid).observeWithColumns(['error']), [rid, tmid]);
	const uploads = useObservable(observable) as TUploadModel[] | undefined;
	const author = useUploadAuthor();

	return useMemo(
		() => ({
			isLoaded: uploads !== undefined,
			pendingMessages: uploads ? toPendingMessages(uploads, author) : NO_PENDING_MESSAGES,
			uploadsById: uploads ? new Map(uploads.map(upload => [upload.id, upload])) : NO_UPLOADS
		}),
		[uploads, author]
	);
};
