import parse from 'url-parse';

export const getMessageIdFromLink = (messageLink?: string): string | undefined =>
	messageLink ? parse(messageLink, true).query.msg : undefined;
