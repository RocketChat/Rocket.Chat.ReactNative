import { type IAttachment } from '~/definitions/IAttachment';

const isSameMedia = (first: IAttachment, second: IAttachment): boolean =>
	(!!first.image_url && first.image_url === second.image_url) ||
	(!!first.video_url && first.video_url === second.video_url) ||
	(!!first.audio_url && first.audio_url === second.audio_url);

export const keepDownloadedMedia = (incoming?: IAttachment[], stored?: IAttachment[]): IAttachment[] | undefined => {
	const downloaded = stored?.filter(attachment => attachment.title_link?.startsWith('file://'));
	if (!downloaded?.length) {
		return incoming;
	}
	return incoming?.map(attachment => {
		const local = downloaded.find(candidate => isSameMedia(candidate, attachment));
		return local ? { ...attachment, title_link: local.title_link, e2e: local.e2e } : attachment;
	});
};
