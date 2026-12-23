import { useEffect, useReducer, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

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
import { useActionSheet } from '../ActionSheet/Provider';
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

const TIME_ZONE = 'UTC';

interface IAndroidDialog {
	owner: object;
	commit: (date: Date) => void;
	closed: boolean;
}

let activeDialog: IAndroidDialog | undefined;
let sheetOpens = 0;

const nextSheetKey = () => {
	sheetOpens += 1;
	return sheetOpens;
};

const isValidDate = (date?: Date): date is Date => date instanceof Date && !Number.isNaN(date.getTime());

const openAndroidDialog = (owner: object, commit: (date: Date) => void, value: Date, testID: string) => {
	const dialog: IAndroidDialog = activeDialog ? Object.assign(activeDialog, { owner, commit }) : { owner, commit, closed: false };
	activeDialog = dialog;
	DateTimePickerAndroid.open({
		testID,
		mode: 'time',
		value,
		timeZoneName: TIME_ZONE,
		onChange: (event, date) => {
			if (dialog.closed) {
				return;
			}
			if (activeDialog === dialog) {
				activeDialog = undefined;
			}
			if (event.type === 'set' && isValidDate(date)) {
				dialog.commit(date);
			}
		}
	});
};

const closeAndroidDialog = (owner: object) => {
	if (activeDialog?.owner === owner) {
		activeDialog.closed = true;
		activeDialog = undefined;
		Promise.resolve(DateTimePickerAndroid.dismiss('time')).catch(() => undefined);
	}
};

export const parseTime = (time?: unknown): Date | undefined => {
	const match = typeof time === 'string' ? TIME_PATTERN.exec(time) : null;
	if (!match) {
		return undefined;
	}
	return new Date(Date.UTC(2000, 0, 1, Number(match[1]), Number(match[2])));
};

export const toTimeValue = (date: Date): string => dayjs.utc(date).format('HH:mm');

const currentTime = () => {
	const now = new Date();
	return new Date(Date.UTC(2000, 0, 1, now.getHours(), now.getMinutes()));
};

const getDisplayText = (selected: Date | undefined, placeholder: ITimePicker['element']['placeholder']) => {
	if (selected) {
		return dayjs.utc(selected).format('LT');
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

interface IPickState {
	value: string;
	confirmed?: Date;
	confirmedPick: number;
	latestPick: number;
	pending?: { pick: number; date: Date };
}

type TPickEvent =
	| { type: 'value'; value: string }
	| { type: 'pick'; pick: number; date: Date }
	| { type: 'settle'; pick: number; date: Date; ok: boolean };

const pickReducer = (state: IPickState, event: TPickEvent): IPickState => {
	switch (event.type) {
		case 'value':
			return {
				...state,
				value: event.value,
				confirmed: parseTime(event.value),
				confirmedPick: state.latestPick,
				pending: undefined
			};
		case 'pick':
			return { ...state, latestPick: event.pick, pending: { pick: event.pick, date: event.date } };
		case 'settle': {
			const accepted = event.ok && event.pick > state.confirmedPick;
			return {
				...state,
				confirmed: accepted ? event.date : state.confirmed,
				confirmedPick: accepted ? event.pick : state.confirmedPick,
				pending: state.pending?.pick === event.pick ? undefined : state.pending
			};
		}
	}
};

const useTimePick = (value: string, action: ITimePicker['action']) => {
	const [state, dispatch] = useReducer(pickReducer, value, initial => ({
		value: initial,
		confirmed: parseTime(initial),
		confirmedPick: 0,
		latestPick: 0
	}));
	const nextPick = useRef(0);
	const mounted = useRef(true);
	const latestAction = useRef(action);

	if (!Object.is(value, state.value)) {
		dispatch({ type: 'value', value });
	}

	useEffect(() => {
		latestAction.current = action;
	}, [action]);

	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	const commit = (date: Date) => {
		if (!mounted.current) {
			return;
		}
		nextPick.current += 1;
		const pick = nextPick.current;
		dispatch({ type: 'pick', pick, date });
		new Promise<boolean>(resolve => resolve(latestAction.current({ value: toTimeValue(date) }))).then(
			ok => dispatch({ type: 'settle', pick, date, ok: ok !== false }),
			() => dispatch({ type: 'settle', pick, date, ok: false })
		);
	};

	return { selected: state.pending ? state.pending.date : state.confirmed, commit };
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
	const confirmed = useRef(false);

	return (
		<View style={styles.sheet}>
			<DateTimePicker
				testID={`${testID}-native`}
				mode='time'
				display='spinner'
				timeZoneName={TIME_ZONE}
				style={styles.wheel}
				value={pending}
				onValueChange={(_event, date) => isValidDate(date) && setPending(date)}
				textColor={colors.fontTitlesLabels}
			/>
			<Button
				title={I18n.t('Confirm')}
				testID={`${testID}-confirm`}
				style={styles.sheetButton}
				onPress={() => {
					if (confirmed.current) {
						return;
					}
					confirmed.current = true;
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
	const { selected, commit } = useTimePick(value, action);
	const dialogOwner = useRef({});
	const placeholder = element?.placeholder;

	useEffect(() => {
		const owner = dialogOwner.current;
		return () => closeAndroidDialog(owner);
	}, []);

	const colors = themes[theme];
	const text = getDisplayText(selected, placeholder);
	const textColor = getTextColor(selected !== undefined, Boolean(error), colors);
	const borderColor = error ? colors.buttonBackgroundDangerDefault : colors.strokeMedium;
	const testID = `uikit-time-picker-${element.actionId ?? ''}`;

	const onPress = () => {
		const initialTime = selected ?? currentTime();
		if (!isAndroid) {
			showActionSheet({
				children: <TimePickerSheet key={nextSheetKey()} initialTime={initialTime} onConfirm={commit} testID={testID} />
			});
			return;
		}
		openAndroidDialog(dialogOwner.current, commit, initialTime, `${testID}-native`);
	};

	return (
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
	);
};
