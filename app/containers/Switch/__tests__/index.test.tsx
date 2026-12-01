import { AccessibilityInfo } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

import Switch from '..';
import { NativeListContext } from '~/containers/List/native/context';
import { haptics } from '~/lib/methods/helpers/haptics';

jest.mock('~/lib/methods/helpers/haptics');
jest.mock('~/containers/List/native/components/Toggle', () => {
	const { Switch: MockSwitch } = jest.requireActual('react-native');
	return ({ value, onValueChange, testID }: { value: boolean; onValueChange: (value: boolean) => void; testID: string }) => (
		<MockSwitch value={value} onValueChange={onValueChange} testID={testID} />
	);
});

describe('Switch', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('plays the Android switch haptic, calls the handler and announces the new state', async () => {
		const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
		const onValueChange = jest.fn();
		await render(<Switch testID='switch' value={false} onValueChange={onValueChange} />);

		fireEvent(screen.getByTestId('switch'), 'valueChange', true);

		expect(haptics.switchToggledOnAndroid).toHaveBeenCalledWith(true);
		expect(onValueChange).toHaveBeenCalledWith(true);
		expect(announce).toHaveBeenCalledWith('Enabled');
	});

	it('plays the Android switch haptic inside a native list', async () => {
		const onValueChange = jest.fn();
		await render(
			<NativeListContext.Provider value={{ sectionIndex: 0 }}>
				<Switch testID='switch' value onValueChange={onValueChange} />
			</NativeListContext.Provider>
		);

		fireEvent(screen.getByTestId('switch'), 'valueChange', false);

		expect(haptics.switchToggledOnAndroid).toHaveBeenCalledWith(false);
		expect(onValueChange).toHaveBeenCalledWith(false);
	});
});
