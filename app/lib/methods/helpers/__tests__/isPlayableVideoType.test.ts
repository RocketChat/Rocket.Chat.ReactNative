const loadIsPlayableVideoType = (isIOS: boolean) => {
	jest.resetModules();
	jest.doMock('../deviceInfo', () => ({ isIOS }));
	return (require('../isPlayableVideoType') as typeof import('../isPlayableVideoType')).isPlayableVideoType;
};

describe('isPlayableVideoType', () => {
	describe('on iOS', () => {
		const isPlayableVideoType = loadIsPlayableVideoType(true);

		it.each(['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/3gpp'])('plays %s', type => {
			expect(isPlayableVideoType(type)).toBe(true);
		});

		it.each(['video/webm', 'video/x-matroska'])('does not play %s', type => {
			expect(isPlayableVideoType(type)).toBe(false);
		});
	});

	describe('on Android', () => {
		const isPlayableVideoType = loadIsPlayableVideoType(false);

		it.each(['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/3gpp', 'video/webm', 'video/x-matroska'])('plays %s', type => {
			expect(isPlayableVideoType(type)).toBe(true);
		});
	});

	it('plays a video of unknown type', () => {
		expect(loadIsPlayableVideoType(true)(undefined)).toBe(true);
	});
});
