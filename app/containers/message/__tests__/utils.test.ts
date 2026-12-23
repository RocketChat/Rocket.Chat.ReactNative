import { getInfoMessage, getPreviewMessageFromAttachment } from '../utils';

describe('getPreviewMessageFromAttachment', () => {
	test('returns the Attachment title when only title is set', () => {
		expect(getPreviewMessageFromAttachment({ title: 'example.png' })).toBe('example.png');
	});

	test('returns the Attachment description when description is set (description wins over title)', () => {
		expect(getPreviewMessageFromAttachment({ title: 'example.png', description: 'A nice photo' })).toBe('A nice photo');
	});

	test('returns the translated caption when translateLanguage matches (translation wins over description and title)', () => {
		expect(
			getPreviewMessageFromAttachment(
				{ title: 'example.png', description: 'A nice photo', translations: { 'pt-BR': 'Uma bela foto' } },
				'pt-BR'
			)
		).toBe('Uma bela foto');
	});

	test('returns undefined when nothing is set', () => {
		expect(getPreviewMessageFromAttachment({})).toBeUndefined();
	});

	test('falls back to description when translateLanguage is set but no matching translation exists', () => {
		expect(getPreviewMessageFromAttachment({ description: 'A nice photo', translations: { fr: 'Belle photo' } }, 'pt-BR')).toBe(
			'A nice photo'
		);
	});

	test('returns the Attachment title when only title is set even if translateLanguage is provided', () => {
		expect(getPreviewMessageFromAttachment({ title: 'example.png' }, 'pt-BR')).toBe('example.png');
	});
});

describe('getInfoMessage', () => {
	const author = { _id: 'uid', username: 'rocket.cat' };

	test('abac-removed-users-from-room renders the singular summary when one member was removed', () => {
		expect(getInfoMessage({ type: 'abac-removed-users-from-room', msg: '1', author, role: '' })).toBe(
			'changed the room attributes, and 1 member was removed by ABAC'
		);
	});

	test('abac-removed-users-from-room renders the plural summary with the count from msg', () => {
		expect(getInfoMessage({ type: 'abac-removed-users-from-room', msg: '50', author, role: '' })).toBe(
			'changed the room attributes, and 50 members were removed by ABAC'
		);
	});

	test.each([
		['room_changed_description', 'changed room description to: '],
		['room_changed_announcement', 'changed room announcement to: '],
		['room_changed_topic', 'changed room topic to: ']
	] as const)('%s shows the new value, or (none) when it was removed', (type, sentence) => {
		expect(getInfoMessage({ type, msg: 'Release at noon', author, role: '' })).toBe(`${sentence}Release at noon`);
		expect(getInfoMessage({ type, msg: '', author, role: '' })).toBe(`${sentence}(none)`);
	});
});
