import { fireEvent, render, screen } from '@testing-library/react-native';

import ListCheckbox from '../ListCheckbox';
import { NativeListContext } from '~/containers/List/native/context';
import { haptics } from '~/lib/methods/helpers/haptics';

jest.mock('~/lib/methods/helpers/haptics');
jest.mock('~/containers/List/native/components/Toggle', () => {
	const { Switch: MockSwitch } = jest.requireActual('react-native');
	return ({ value, onValueChange, testID }: { value: boolean; onValueChange: (value: boolean) => void; testID: string }) => (
		<MockSwitch value={value} onValueChange={onValueChange} testID={testID} />
	);
});

describe('ListCheckbox', () => {
	it('plays the Android switch haptic when its native toggle changes', async () => {
		const onValueChange = jest.fn();
		await render(
			<NativeListContext.Provider value={{ sectionIndex: 0 }}>
				<ListCheckbox testID='checkbox' value={false} onValueChange={onValueChange} />
			</NativeListContext.Provider>
		);

		fireEvent(screen.getByTestId('checkbox'), 'valueChange', true);

		expect(haptics.switchToggledOnAndroid).toHaveBeenCalledWith(true);
		expect(onValueChange).toHaveBeenCalledWith(true);
	});
});
