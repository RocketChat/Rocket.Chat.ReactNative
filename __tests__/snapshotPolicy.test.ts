const snapshotMatchers = [
	'toMatchSnapshot',
	'toMatchInlineSnapshot',
	'toThrowErrorMatchingSnapshot',
	'toThrowErrorMatchingInlineSnapshot'
] as const;

test.each(snapshotMatchers)('rejects %s even when negated', matcher => {
	const throwError = () => {
		throw new Error('message');
	};
	expect(() => expect(throwError)[matcher]()).toThrow('Snapshots are not used');
	expect(() => expect(throwError).not[matcher]()).toThrow('Snapshots are not used');
});
