import { formatText } from './formatText';

describe('FormatText', () => {
	test('Format <http://link|Text> to be [Text](http://link)', () => {
		expect(formatText('<http://link|Text>')).toBe('[Text](http://link)');
	});
	test('render test (arabic)', () => {
		expect(formatText('اختبا <http://link|ر123>')).toBe('اختبا [ر123](http://link)');
	});
});
