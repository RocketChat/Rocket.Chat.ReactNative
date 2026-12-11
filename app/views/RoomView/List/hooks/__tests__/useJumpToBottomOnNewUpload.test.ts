import { renderHook } from '@testing-library/react-native';

import { useJumpToBottomOnNewUpload } from '../useJumpToBottomOnNewUpload';

const uploads = (...ids: string[]) => new Map(ids.map(id => [id, {}]));

type TProps = { isLoaded: boolean; uploadsById: Map<string, unknown> };

const renderJump = (initial: TProps) => {
	const jumpToBottom = jest.fn();
	const view = renderHook((props: TProps) => useJumpToBottomOnNewUpload({ ...props, jumpToBottom }), { initialProps: initial });
	return { ...view, jumpToBottom };
};

describe('useJumpToBottomOnNewUpload', () => {
	it('stays put for the uploads already there when the room opens', () => {
		const { rerender, jumpToBottom } = renderJump({ isLoaded: false, uploadsById: uploads() });

		rerender({ isLoaded: true, uploadsById: uploads('failed-before') });

		expect(jumpToBottom).not.toHaveBeenCalled();
	});

	it('jumps to the Live Tail when an upload starts', () => {
		const { rerender, jumpToBottom } = renderJump({ isLoaded: true, uploadsById: uploads('a') });

		rerender({ isLoaded: true, uploadsById: uploads('b', 'a') });

		expect(jumpToBottom).toHaveBeenCalledTimes(1);
	});

	it('stays put when an upload finishes or is cancelled', () => {
		const { rerender, jumpToBottom } = renderJump({ isLoaded: true, uploadsById: uploads('a', 'b') });

		rerender({ isLoaded: true, uploadsById: uploads('a') });

		expect(jumpToBottom).not.toHaveBeenCalled();
	});
});
