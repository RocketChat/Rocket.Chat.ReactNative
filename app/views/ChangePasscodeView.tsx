import { useCallback, useEffect, useState, memo } from 'react';
import { StyleSheet } from 'react-native';
import useDeepCompareEffect from 'use-deep-compare-effect';
import isEmpty from 'lodash/isEmpty';
import Modal from 'react-native-modal';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { hasNotch } from '../lib/methods/helpers/deviceInfo';
import { PasscodeChoose } from '../containers/Passcode';
import { emitter } from '~/lib/methods/helpers/emitter';
import { CustomIcon } from '../containers/CustomIcon';
import { CHANGE_PASSCODE_EMITTER } from '../lib/constants/localAuthentication';
import { useDeferredModalSettle } from '../lib/hooks/useDeferredModalSettle';
import Touch from '../containers/Touch';

const styles = StyleSheet.create({
	container: {
		flex: 1
	},
	modal: {
		margin: 0
	},
	close: {
		position: 'absolute',
		top: hasNotch ? 50 : 30,
		left: 15
	}
});

interface IArgs {
	submit(passcode: string): void;
	cancel(): void;
	force: boolean;
}

const ChangePasscodeView = memo(() => {
	const [visible, setVisible] = useState(false);
	const [data, setData] = useState<Partial<IArgs>>({});
	const [requestId, setRequestId] = useState(0);
	const { onShow, defer, onModalHide } = useDeferredModalSettle<Partial<IArgs>>();

	useDeepCompareEffect(() => {
		if (!isEmpty(data)) {
			setVisible(true);
		} else {
			setVisible(false);
		}
	}, [data]);

	const showChangePasscode = useCallback(
		(args: IArgs) => {
			onShow(args);
			setRequestId(current => current + 1);
			setData(args);
		},
		[onShow]
	);

	const onSubmit = (passcode: string) => {
		const { submit } = data;
		defer(submit ? () => submit(passcode) : null);
		setData({});
	};

	const onCancel = () => {
		defer(data.cancel || null);
		setData({});
	};

	useEffect(() => {
		emitter.on(CHANGE_PASSCODE_EMITTER, showChangePasscode);
		return () => {
			emitter.off(CHANGE_PASSCODE_EMITTER, showChangePasscode);
		};
	}, [showChangePasscode]);

	return (
		<Modal useNativeDriver isVisible={visible} hideModalContentWhileAnimating style={styles.modal} onModalHide={onModalHide}>
			<GestureHandlerRootView style={styles.container}>
				<PasscodeChoose key={requestId} finishProcess={onSubmit} force={data?.force} />
				{!data?.force ? (
					<Touch onPress={onCancel} style={styles.close}>
						<CustomIcon name='close' size={30} />
					</Touch>
				) : null}
			</GestureHandlerRootView>
		</Modal>
	);
});

export default ChangePasscodeView;
