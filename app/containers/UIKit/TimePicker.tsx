import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import DateTimePicker, { type BaseProps } from '@react-native-community/datetimepicker';

import dayjs from '~/lib/dayjs';
import { textParser } from './utils';
import { themes } from '~/lib/constants/colors';
import sharedStyles from '~/views/Styles';
import { CustomIcon } from '../CustomIcon';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';
import { useTheme } from '~/theme';
import ActivityIndicator from '../ActivityIndicator';
import { type ITimePicker } from './interfaces';
import Touch from '../Touch';

const TIME_PATTERN = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

const styles = StyleSheet.create({
	input: {
		height: 48,
		paddingLeft: 16,
		borderWidth: 1,
		borderRadius: 4,
		alignItems: 'center',
		flexDirection: 'row'
	},
	inputText: {
		...sharedStyles.textRegular,
		fontSize: 14,
		flex: 1,
		paddingRight: 44
	},
	icon: {
		right: 16,
		position: 'absolute'
	},
	loading: {
		padding: 0
	}
});

export const parseTime = (time?: unknown): Date | undefined => {
	const match = typeof time === 'string' ? TIME_PATTERN.exec(time) : null;
	if (!match) {
		return undefined;
	}
	return new Date(2000, 0, 1, Number(match[1]), Number(match[2]), 0, 0);
};

export const toTimeValue = (date: Date): string => dayjs(date).format('HH:mm');

const getDisplayText = (selected: Date | undefined, placeholder: ITimePicker['element']['placeholder']) => {
	if (selected) {
		return dayjs(selected).format('LT');
	}
	return placeholder ? textParser([placeholder]) : '';
};

const getTextColor = (hasTime: boolean, hasError: boolean, colors: (typeof themes)[keyof typeof themes]) => {
	if (!hasTime) {
		return colors.fontSecondaryInfo;
	}
	return hasError ? colors.fontDanger : colors.fontTitlesLabels;
};

export const TimePicker = ({ element, action, loading, value, error }: ITimePicker) => {
	const { theme } = useTheme();
	const [show, onShow] = useState(false);
	const [selected, setSelected] = useState(() => parseTime(value));
	const [prevValue, setPrevValue] = useState(value);
	const placeholder = element?.placeholder;

	const confirmed = useRef(selected);
	const pendingPicks = useRef(0);

	if (!Object.is(value, prevValue)) {
		setPrevValue(value);
		setSelected(parseTime(value));
	}

	useEffect(() => {
		confirmed.current = parseTime(value);
	}, [value]);

	const hidePicker = () => onShow(false);

	const onValueChange: BaseProps['onValueChange'] = (event, date) => {
		const isCancel = 'type' in event && (event.type === 'dismissed' || event.type === 'neutralButtonPressed');
		if (isAndroid || isCancel) {
			hidePicker();
		}
		if (!date || isCancel) {
			return;
		}
		setSelected(date);
		pendingPicks.current += 1;
		action({ value: toTimeValue(date) }).then(ok => {
			pendingPicks.current -= 1;
			if (ok !== false) {
				confirmed.current = date;
			}
			if (pendingPicks.current === 0) {
				setSelected(confirmed.current);
			}
		});
	};

	const colors = themes[theme];
	const text = getDisplayText(selected, placeholder);
	const textColor = getTextColor(selected !== undefined, Boolean(error), colors);
	const borderColor = error ? colors.buttonBackgroundDangerDefault : colors.strokeLight;
	const testID = `uikit-time-picker-${element.actionId ?? ''}`;

	const content = show ? (
		<DateTimePicker
			testID={`${testID}-native`}
			mode='time'
			display={isAndroid ? 'default' : 'spinner'}
			value={selected ?? new Date()}
			onValueChange={onValueChange}
			onDismiss={hidePicker}
			onNeutralButtonPress={hidePicker}
			textColor={colors.fontTitlesLabels}
		/>
	) : null;

	return (
		<>
			<Touch
				testID={testID}
				accessibilityRole='button'
				accessibilityLabel={text}
				onPress={() => onShow(!show)}
				style={{ backgroundColor: colors.surfaceRoom }}>
				<View style={[styles.input, { borderColor }]}>
					<Text style={[styles.inputText, { color: textColor }]}>{text}</Text>
					{loading ? (
						<ActivityIndicator style={[styles.loading, styles.icon]} />
					) : (
						<CustomIcon
							name='clock'
							size={20}
							color={error ? colors.buttonBackgroundDangerDefault : colors.fontSecondaryInfo}
							style={styles.icon}
						/>
					)}
				</View>
			</Touch>
			{content}
		</>
	);
};
