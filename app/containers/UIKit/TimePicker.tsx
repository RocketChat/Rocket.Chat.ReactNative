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
import Button from '../Button';
import { hideActionSheetRef, useActionSheet } from '../ActionSheet/Provider';
import I18n from '~/i18n';

const TIME_PATTERN = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

const styles = StyleSheet.create({
	touch: {
		borderRadius: 4,
		overflow: 'hidden'
	},
	input: {
		minHeight: 48,
		paddingLeft: 16,
		paddingRight: 48,
		paddingVertical: 13,
		borderWidth: 1,
		borderRadius: 4,
		justifyContent: 'center'
	},
	inputText: {
		...sharedStyles.textRegular,
		fontSize: 16,
		lineHeight: 22
	},
	icon: {
		right: 16,
		position: 'absolute'
	},
	loading: {
		padding: 0
	},
	sheet: {
		paddingBottom: 16
	},
	wheel: {
		height: 216,
		alignSelf: 'center'
	},
	sheetButton: {
		alignSelf: 'stretch',
		marginHorizontal: 16,
		marginTop: 8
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

const getAccessibilityLabel = (text: string) => text || I18n.t('Choose_a_time');

const getTextColor = (hasTime: boolean, hasError: boolean, colors: (typeof themes)[keyof typeof themes]) => {
	if (hasError) {
		return colors.fontDanger;
	}
	return hasTime ? colors.fontTitlesLabels : colors.fontAnnotation;
};

interface ITimePickerSheet {
	initialTime: Date;
	onConfirm: (date: Date) => void;
	testID: string;
}

const TimePickerSheet = ({ initialTime, onConfirm, testID }: ITimePickerSheet) => {
	const { colors } = useTheme();
	const { hideActionSheet } = useActionSheet();
	const [pending, setPending] = useState(initialTime);

	return (
		<View style={styles.sheet}>
			<DateTimePicker
				testID={`${testID}-native`}
				mode='time'
				display='spinner'
				style={styles.wheel}
				value={pending}
				onValueChange={(_event, date) => date && setPending(date)}
				textColor={colors.fontTitlesLabels}
			/>
			<Button
				title={I18n.t('Confirm')}
				testID={`${testID}-confirm`}
				style={styles.sheetButton}
				onPress={() => {
					hideActionSheet();
					onConfirm(pending);
				}}
			/>
		</View>
	);
};

export const TimePicker = ({ element, action, loading, value, error }: ITimePicker) => {
	const { theme } = useTheme();
	const { showActionSheet } = useActionSheet();
	const [show, onShow] = useState(false);
	const [selected, setSelected] = useState(() => parseTime(value));
	const [prevValue, setPrevValue] = useState(value);
	const placeholder = element?.placeholder;

	const confirmed = useRef(selected);
	const latestPick = useRef(0);
	const confirmedPick = useRef(0);
	const latestSettled = useRef(true);
	const sheetOpen = useRef(false);
	const mounted = useRef(true);

	if (!Object.is(value, prevValue)) {
		setPrevValue(value);
		setSelected(parseTime(value));
	}

	useEffect(() => {
		confirmed.current = parseTime(value);
	}, [value]);

	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
			if (sheetOpen.current) {
				sheetOpen.current = false;
				hideActionSheetRef();
			}
		};
	}, []);

	const hidePicker = () => onShow(false);

	const commit = (date: Date) => {
		if (!mounted.current) {
			return;
		}
		latestPick.current += 1;
		const pick = latestPick.current;
		latestSettled.current = false;
		setSelected(date);
		action({ value: toTimeValue(date) }).then(ok => {
			if (ok !== false && pick > confirmedPick.current) {
				confirmed.current = date;
				confirmedPick.current = pick;
			}
			if (pick === latestPick.current) {
				latestSettled.current = true;
			}
			if (latestSettled.current && mounted.current) {
				setSelected(confirmed.current);
			}
		});
	};

	const onValueChange: BaseProps['onValueChange'] = (event, date) => {
		const isCancel = 'type' in event && (event.type === 'dismissed' || event.type === 'neutralButtonPressed');
		hidePicker();
		if (date && !isCancel) {
			commit(date);
		}
	};

	const colors = themes[theme];
	const text = getDisplayText(selected, placeholder);
	const textColor = getTextColor(selected !== undefined, Boolean(error), colors);
	const borderColor = error ? colors.buttonBackgroundDangerDefault : colors.strokeMedium;
	const testID = `uikit-time-picker-${element.actionId ?? ''}`;

	const onPress = () => {
		if (isAndroid) {
			onShow(true);
			return;
		}
		sheetOpen.current = true;
		showActionSheet({
			children: <TimePickerSheet initialTime={selected ?? new Date()} onConfirm={commit} testID={testID} />,
			onClose: () => {
				sheetOpen.current = false;
			}
		});
	};

	const content = show ? (
		<DateTimePicker
			testID={`${testID}-native`}
			mode='time'
			display='default'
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
				accessibilityLabel={getAccessibilityLabel(text)}
				onPress={onPress}
				style={[styles.touch, { backgroundColor: colors.surfaceLight }]}>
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
