const throwError = () => {
	throw new Error('message');
};

test.each([
	['toMatchSnapshot', () => expect(throwError).toMatchSnapshot(), () => expect(throwError).not.toMatchSnapshot()],
	[
		'toMatchInlineSnapshot',
		() => expect(throwError).toMatchInlineSnapshot(),
		() => expect(throwError).not.toMatchInlineSnapshot()
	],
	[
		'toThrowErrorMatchingSnapshot',
		() => expect(throwError).toThrowErrorMatchingSnapshot(),
		() => expect(throwError).not.toThrowErrorMatchingSnapshot()
	],
	[
		'toThrowErrorMatchingInlineSnapshot',
		() => expect(throwError).toThrowErrorMatchingInlineSnapshot(),
		() => expect(throwError).not.toThrowErrorMatchingInlineSnapshot()
	]
])('rejects %s even when negated', (_matcher, assertSnapshot, assertNegatedSnapshot) => {
	expect(assertSnapshot).toThrow('Snapshots are not used');
	expect(assertNegatedSnapshot).toThrow('Snapshots are not used');
});
