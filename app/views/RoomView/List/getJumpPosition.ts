export const getJumpPosition = (topInset: number, bottomInset: number) => ({
	viewPosition: 0.5,
	viewOffset: (topInset - bottomInset) / 2
});
