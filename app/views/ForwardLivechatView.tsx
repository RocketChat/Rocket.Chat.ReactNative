import isEmpty from 'lodash/isEmpty';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useDispatch } from 'react-redux';

import { forwardRoom, type ITransferData } from '../actions/room';
import OrSeparator from '../containers/OrSeparator';
import Input from '../containers/UIKit/MultiSelect/Input';
import { type IServerRoom } from '../definitions/IRoom';
import I18n from '../i18n';
import { useAppNavigation, useAppRoute } from '../lib/hooks/navigation';
import { usersAutoComplete, getRoomInfo, getDepartments } from '../lib/services/restApi';
import { type TNavigation } from '../stacks/stackType';
import { useTheme } from '../theme';
import { type IOptionsField } from './NotificationPreferencesView/options';
import NativeHeaderSpacer from '~/containers/NativeHeaderSpacer';
import { screenBackgroundColor } from '~/lib/methods/helpers/screenBackgroundColor';

const styles = StyleSheet.create({
	container: {
		flex: 1,
		padding: 16
	}
});

const COUNT_DEPARTMENT = 50;

const fetchDepartmentsPage = async (text: string, offset: number) => {
	try {
		const result = await getDepartments({ count: COUNT_DEPARTMENT, text, offset });
		if (result.success) {
			const parsedDepartments = result.departments.map(department => ({
				label: department.name,
				value: department._id
			}));
			return { data: parsedDepartments, total: result?.total, offset: result?.offset };
		}
	} catch {
		// do nothing
	}
};

const fetchAvailableAgents = async (room: IServerRoom, term: string) => {
	try {
		const { servedBy: { _id: agentId } = {} } = room;
		const _id = agentId && { $ne: agentId };
		const result = await usersAutoComplete({
			conditions: { _id, status: { $ne: 'offline' }, statusLivechat: 'available' },
			term
		});
		if (result.success) {
			return result.items.flatMap(user => (user.username ? [{ label: user.username, value: user._id }] : []));
		}
	} catch {
		// do nothing
	}
};

const ForwardLivechatView = (): ReactElement => {
	const { navigate, setOptions } = useAppNavigation<TNavigation, 'PickerView'>();
	const {
		params: { rid }
	} = useAppRoute<TNavigation, 'ForwardLivechatView'>();
	const departmentsRef = useRef<IOptionsField[]>([]);
	const [departmentId, setDepartment] = useState('');
	const departmentTotalRef = useRef(0);
	const usersRef = useRef<IOptionsField[]>([]);
	const [userId, setUser] = useState();
	const [room, setRoom] = useState({} as IServerRoom);
	const dispatch = useDispatch();
	const { colors } = useTheme();

	const handleGetDepartments = async (text = '', offset = 0) => {
		const page = await fetchDepartmentsPage(text, offset);
		if (page && !text && !offset) {
			departmentsRef.current = page.data;
			departmentTotalRef.current = page.total;
		}
		return page;
	};

	const getUsers = async (term = '') => {
		const users = await fetchAvailableAgents(room, term);
		if (!users) {
			return;
		}
		if (!term) {
			usersRef.current = users;
		}
		return { data: users };
	};

	const getRoom = async () => {
		try {
			const result = await getRoomInfo(rid);
			if (result.success) {
				setRoom(result.room as IServerRoom);
			}
		} catch {
			// do nothing
		}
	};

	const submit = () => {
		const transferData: ITransferData = { roomId: rid };

		if (!departmentId && !userId) {
			return;
		}

		if (userId) {
			transferData.userId = userId;
		} else {
			transferData.departmentId = departmentId;
		}

		dispatch(forwardRoom(rid, transferData));
	};

	useEffect(() => {
		setOptions({
			title: I18n.t('Forward_Chat')
		});
		getRoom();
	}, []);

	useEffect(() => {
		if (!isEmpty(room)) {
			getUsers();
			handleGetDepartments();
		}
	}, [room]);

	useEffect(() => {
		if (departmentId || userId) {
			submit();
		}
	}, [departmentId, userId]);

	const onPressDepartment = () => {
		navigate('PickerView', {
			title: I18n.t('Forward_to_department'),
			value: room?.departmentId,
			data: departmentsRef.current,
			onChangeValue: setDepartment,
			onSearch: handleGetDepartments,
			onEndReached: handleGetDepartments,
			total: departmentTotalRef.current
		});
	};

	const onPressUser = () => {
		navigate('PickerView', {
			title: I18n.t('Forward_to_user'),
			data: usersRef.current,
			onChangeValue: setUser,
			onSearch: getUsers
		});
	};

	return (
		<View style={[styles.container, { backgroundColor: screenBackgroundColor(colors, 'surfaceHover') }]}>
			<NativeHeaderSpacer />
			<Input onPress={onPressDepartment} placeholder={I18n.t('Select_a_Department')} />
			<OrSeparator />
			<Input onPress={onPressUser} placeholder={I18n.t('Select_a_User')} />
		</View>
	);
};

export default ForwardLivechatView;
