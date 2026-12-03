import { act, renderHook } from '@testing-library/react-native';
import { type Options } from '@rocket.chat/message-parser';

import { parseOffThread } from '../../../../app/containers/markdown/parseOffThread';
import { useMessageRoot } from '../../../../app/containers/markdown/hooks/useMessageRoot';
import { getParsedRoot, subscribeToParsedRoot } from '../../../../app/containers/markdown/parseMessage';

const mockParseOptions: Options = { emoticons: true };
const PARSE_OPTIONS = mockParseOptions;

jest.mock('../../../../app/containers/markdown/parseOffThread', () => ({ parseOffThread: jest.fn() }));
jest.mock('../../../../app/containers/markdown/hooks/useParseOptions', () => ({ useParseOptions: () => mockParseOptions }));
jest.mock('../../../../app/lib/methods/helpers/log', () => jest.fn());

const parseOffThreadMock = jest.mocked(parseOffThread);
const realParse = jest.requireActual<typeof import('@rocket.chat/message-parser')>('@rocket.chat/message-parser').parse;

const parseCallsFor = (msg: string) => parseOffThreadMock.mock.calls.filter(([calledMsg]) => calledMsg === msg);
const finishParseOf = (msg: string) => {
	const [calledMsg, options, onParsed] = parseCallsFor(msg)[0];
	onParsed(realParse(calledMsg, options));
};
const otherMessageMountsParsesAndUnmounts = (msg: string) => {
	const unsubscribe = subscribeToParsedRoot(msg, PARSE_OPTIONS, jest.fn());
	act(() => finishParseOf(msg));
	unsubscribe();
};

beforeEach(() => {
	parseOffThreadMock.mockReset();
});

describe('eviction of a listened key (fixed)', () => {
	it('a mounted message keeps its root while 200 other messages store theirs', () => {
		const mounted = 'eviction **mounted**';
		const { result, rerender } = renderHook(() => useMessageRoot(mounted, undefined));
		expect(result.current).toBeUndefined();
		expect(parseCallsFor(mounted)).toHaveLength(1);

		act(() => finishParseOf(mounted));
		const shownRoot = result.current;
		expect(shownRoot?.[0].type).toBe('PARAGRAPH');

		Array.from({ length: 200 }, (_, index) => otherMessageMountsParsesAndUnmounts(`eviction other ${index}`));
		expect(getParsedRoot(mounted, PARSE_OPTIONS)).toBe(shownRoot);

		rerender({});
		expect(result.current).toBe(shownRoot);
		expect(parseCallsFor(mounted)).toHaveLength(1);
	});
});

describe('synchronous parse failure (fixed)', () => {
	it('a parse that fails before it starts shows the plain text and leaves the key not parsing', () => {
		const msg = 'sync failure **message**';
		parseOffThreadMock.mockImplementationOnce((_msg, _options, onParsed) => onParsed(null));

		const { result, unmount } = renderHook(() => useMessageRoot(msg, undefined));
		expect(result.current).toEqual([{ type: 'PARAGRAPH', value: [{ type: 'PLAIN_TEXT', value: msg }] }]);

		unmount();
		const remounted = renderHook(() => useMessageRoot(msg, undefined));
		expect(remounted.result.current).toEqual(result.current);
		expect(parseCallsFor(msg)).toHaveLength(1);
	});

	it('the real parseOffThread reports a failed parse instead of throwing when the worklet runtime cannot be created', () => {
		jest.isolateModules(() => {
			jest.doMock('react-native-worklets', () => ({
				createWorkletRuntime: () => {
					throw new Error('createWorkletRuntime failed');
				},
				runOnRuntimeAsync: jest.fn()
			}));
			const real = jest.requireActual<typeof import('../../../../app/containers/markdown/parseOffThread')>(
				'../../../../app/containers/markdown/parseOffThread'
			);
			const onParsed = jest.fn();
			expect(() => real.parseOffThread('x', PARSE_OPTIONS, onParsed)).not.toThrow();
			expect(onParsed).toHaveBeenCalledWith(null);
		});
	});
});
