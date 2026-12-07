import { formatHyperlink } from './formatHyperlink';

describe('FormatText', () => {
	test('Format "[ ](https://open.rocket.chat/) Test" to be Test', () => {
		expect(formatHyperlink('[ ](https://open.rocket.chat/) Test')).toBe('Test');
	});
	test('Format "[Open](https://open.rocket.chat/) Test" to be Test', () => {
		expect(formatHyperlink('[Open](https://open.rocket.chat/) Test')).toBe('[Open](https://open.rocket.chat/) Test');
	});
});
