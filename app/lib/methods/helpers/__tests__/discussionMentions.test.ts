import { getChannelMentionLabel, getMentionedDiscussionNames, replaceDiscussionMentions } from '../discussionMentions';

const DISCUSSION_NAME = 'oBQqALQgLGiATgdHp';
const discussion = { _id: 'd1', name: DISCUSSION_NAME, fname: 'Release planning' };

describe('getChannelMentionLabel', () => {
	it('labels a discussion with its display name', () => {
		expect(getChannelMentionLabel(discussion)).toBe('Release planning');
	});

	it('keeps the mentioned name of a channel whose display name differs', () => {
		expect(getChannelMentionLabel({ name: 'my-channel', fname: 'My Channel' })).toBe('my-channel');
		expect(getChannelMentionLabel({ name: 'marketingsupports', fname: 'Marketing Supports!' })).toBe('marketingsupports');
	});

	it('drops the spaces around a discussion name', () => {
		expect(getChannelMentionLabel({ ...discussion, fname: ' Release planning ' })).toBe('Release planning');
	});

	it('keeps the discussion ID when the display name is unknown or blank', () => {
		expect(getChannelMentionLabel({ name: DISCUSSION_NAME })).toBe(DISCUSSION_NAME);
		expect(getChannelMentionLabel({ name: DISCUSSION_NAME, fname: ' ' })).toBe(DISCUSSION_NAME);
	});
});

describe('getMentionedDiscussionNames', () => {
	it('lists each mentioned discussion once and leaves channels out', () => {
		expect(getMentionedDiscussionNames(`#${DISCUSSION_NAME} #general (#${DISCUSSION_NAME})`)).toEqual([DISCUSSION_NAME]);
	});

	it.each(['[', '_', '`', '😀', '❤️', '👍🏽', '1️⃣', 'ℹ️', ':smile:', ':)', '@all', '[docs](https://rocket.chat)'])(
		'finds a discussion mentioned right after %p',
		precedingText => {
			expect(getMentionedDiscussionNames(`${precedingText}#${DISCUSSION_NAME}`)).toEqual([DISCUSSION_NAME]);
		}
	);
});

describe('replaceDiscussionMentions', () => {
	it.each([
		[`#${DISCUSSION_NAME}`, '#Release planning'],
		[`see #${DISCUSSION_NAME}, then #${DISCUSSION_NAME}`, 'see #Release planning, then #Release planning'],
		[`(#${DISCUSSION_NAME})`, '(#Release planning)'],
		[`[#${DISCUSSION_NAME}]`, '[#Release planning]'],
		[`😀#${DISCUSSION_NAME}`, '😀#Release planning'],
		[`#${DISCUSSION_NAME}\u0301`, '#Release planning\u0301']
	])('shows the discussion name in %p', (text, expected) => {
		expect(replaceDiscussionMentions(text, [discussion])).toBe(expected);
	});

	it.each([
		`#${DISCUSSION_NAME}-notes`,
		`#${DISCUSSION_NAME}é`,
		`#team-${DISCUSSION_NAME}`,
		`word#${DISCUSSION_NAME}`,
		`cafe\u0301#${DISCUSSION_NAME}`,
		`हि#${DISCUSSION_NAME}`,
		`https://rocket.chat/#${DISCUSSION_NAME}`,
		`https://rocket.chat/?tab=#${DISCUSSION_NAME}`,
		DISCUSSION_NAME
	])('leaves %p alone because the ID is only part of a longer word or not a mention', text => {
		expect(replaceDiscussionMentions(text, [discussion])).toBe(text);
	});

	it('leaves channel mentions as typed', () => {
		const channels = [
			{ name: 'general', fname: 'general' },
			{ name: 'my-channel', fname: 'My Channel' }
		];
		expect(replaceDiscussionMentions('#general #my-channel #unknown', channels)).toBe('#general #my-channel #unknown');
	});

	it('inserts a name with replacement patterns literally', () => {
		expect(replaceDiscussionMentions(`#${DISCUSSION_NAME}`, [{ ...discussion, fname: "$& costs $1 $'" }])).toBe(
			"#$& costs $1 $'"
		);
	});
});
