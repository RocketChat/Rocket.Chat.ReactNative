import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import DateTimePicker, { type BaseProps } from '@react-native-community/datetimepicker';
import { BlockContext } from '@rocket.chat/ui-kit';

import dayjs from '~/lib/dayjs';
import Button from '../Button';
import { textParser } from './utils';
import { themes } from '~/lib/constants/colors';
import sharedStyles from '~/views/Styles';
import { CustomIcon } from '../CustomIcon';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';
import { useTheme } from '~/theme';
import ActivityIndicator from '../ActivityIndicator';
import { type IDatePicker } from './interfaces';
import Touch from '../Touch';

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
		fontSize: 14
	},
	icon: {
		right: 16,
		position: 'absolute'
	},
	loading: {
		padding: 0
	}
});

export const parseCalendarDate = (input: string | undefined): Date => {
	const match = input?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
	if (match) {
		const [, year, month, day] = match.map(Number);
		const date = new Date(0, 0, 1);
		date.setFullYear(year, month - 1, day);
		if (date.getMonth() === month - 1 && date.getDate() === day) {
			return date;
		}
	}
	return new Date(input as string);
};

export const DatePicker = ({ element, language, action, context, loading, value, error }: IDatePicker) => {
	const { theme } = useTheme();
	const [show, onShow] = useState(false);
	const initial_date = element?.initialDate;
	const placeholder = element?.placeholder;

	const [currentDate, onChangeDate] = useState(() => parseCalendarDate(initial_date || value));

	const onChange: BaseProps['onChange'] = ({ nativeEvent: { timestamp } }, date?) => {
		if (date || timestamp) {
			const newDate = date || new Date(timestamp);
			onChangeDate(newDate);
			if (isAndroid) {
				onShow(false);
			}
			action({ value: dayjs(newDate).format('YYYY-MM-DD') });
		}
	};

	let button = placeholder ? <Button title={textParser([placeholder])} onPress={() => onShow(!show)} loading={loading} /> : null;

	if (context === BlockContext.FORM) {
		button = (
			<Touch onPress={() => onShow(!show)} style={{ backgroundColor: themes[theme].surfaceRoom }}>
				<View
					style={[
						styles.input,
						{ borderColor: error ? themes[theme].buttonBackgroundDangerDefault : themes[theme].strokeLight }
					]}>
					<Text style={[styles.inputText, { color: error ? themes[theme].fontDanger : themes[theme].fontTitlesLabels }]}>
						{currentDate.toLocaleDateString(language)}
					</Text>
					{loading ? (
						<ActivityIndicator style={[styles.loading, styles.icon]} />
					) : (
						<CustomIcon
							name='calendar'
							size={20}
							color={error ? themes[theme].buttonBackgroundDangerDefault : themes[theme].fontSecondaryInfo}
							style={styles.icon}
						/>
					)}
				</View>
			</Touch>
		);
	}

	const content = show ? (
		<DateTimePicker
			mode='date'
			display={isAndroid ? 'default' : 'inline'}
			value={currentDate}
			onChange={onChange}
			textColor={themes[theme].fontTitlesLabels}
		/>
	) : null;

	return (
		<>
			{button}
			{content}
		</>
	);
};
