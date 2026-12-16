export const getJumpPosition = (topInset: number) =>
	topInset ? { viewPosition: 0.5, viewOffset: topInset / 2 } : { viewPosition: 0.5 };
