import { Component, Fragment, type ReactElement } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { type RouteProp } from '@react-navigation/native';
import { connect } from 'react-redux';

import { type TSupportedThemes } from '../theme';
import EventEmitter from '../lib/methods/helpers/events';
import { headerLeftActions, headerRightActions } from '../lib/methods/helpers/navigation/headerActions';
import { ModalBlockWithContext } from '../containers/UIKit/MessageBlock';
import ActivityIndicator from '../containers/ActivityIndicator';
import { countImplicitSubmissionFields, getBlockElements, getInitialValue, textParser } from '../containers/UIKit/utils';
import { type MasterDetailInsideStackParamList } from '../stacks/MasterDetailStack/types';
import { ContainerTypes, ModalActions, type TModalAction } from '../containers/UIKit/interfaces';
import { triggerBlockAction, triggerCancel, triggerSubmitView } from '~/lib/apps/actions';
import { type IApplicationState } from '../definitions/redux';
import { type TAnyMessageModel } from '../definitions/IMessage';
import KeyboardView from '../containers/KeyboardView';
import { MessageRoomProvider } from '../containers/message/stores/MessageRoomStore';
import { A11yGateProvider } from '../containers/message/stores/A11yGate';
import { MessageProvider } from '../containers/message/stores/MessageStore';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';
import { useScrollBottomInset } from '~/lib/hooks/useScrollBottomInset';

const styles = StyleSheet.create({
	content: {
		padding: 16
	}
});

interface IValueBlockId {
	value: string;
	blockId: string;
}

type TElementToState = [string, IValueBlockId];
interface IActions {
	actionId: string;
	value: any;
	blockId?: string;
}

interface IValues {
	[key: string]: {
		[key: string]: string;
	};
}
interface IModalBlockViewState {
	data: any;
	loading: boolean;
	errors?: any;
}

interface IModalBlockViewProps {
	navigation: NativeStackNavigationProp<MasterDetailInsideStackParamList, 'ModalBlockView'>;
	route: RouteProp<MasterDetailInsideStackParamList, 'ModalBlockView'>;
	theme: TSupportedThemes;
	language: string;
}

// eslint-disable-next-line no-sequences
Object.fromEntries = Object.fromEntries || ((arr: any[]) => arr.reduce((acc, [k, v]) => ((acc[k] = v), acc), {}));
const groupStateByBlockIdMap = (obj: any, [key, { blockId, value }]: TElementToState) => {
	obj[blockId] = obj[blockId] || {};
	obj[blockId][key] = value;
	return obj;
};
const groupStateByBlockId = (obj: { [key: string]: any }) => Object.entries(obj).reduce(groupStateByBlockIdMap, {});
const filterInputFields = ({ element, elements = [] }: { element: any; elements?: any[] }) => {
	if (element && getInitialValue(element) !== undefined) {
		return true;
	}
	if (elements.length && elements.map(e => ({ element: e })).filter(filterInputFields).length) {
		return true;
	}
};

const mapElementToState = ({ element, blockId, elements = [] }: { element: any; blockId: string; elements?: any[] }): any => {
	if (elements.length) {
		return elements
			.map(e => ({ element: e, blockId }))
			.filter(filterInputFields)
			.map(mapElementToState);
	}
	return [element.actionId, { value: getInitialValue(element), blockId }];
};
const blockShape = (block: any): string => {
	if (block?.type === 'conditional') {
		return `conditional[${(Array.isArray(block.render) ? block.render : []).map(blockShape).join('|')}]`;
	}
	const contextElements = block?.type === 'context' && Array.isArray(block.elements) ? block.elements : [];
	return `${block?.type}(${[...getBlockElements(block), ...contextElements].map(element => element?.type).join(',')})`;
};
const reduceState = (obj: any, el: any) =>
	Array.isArray(el[0]) ? { ...obj, ...Object.fromEntries(el) } : { ...obj, [el[0]]: el[1] };

const InsetScrollView = ({ children }: { children: ReactElement }) => {
	const bottom = useScrollBottomInset();
	const isKeyboardVisible = useKeyboardState(state => state.isVisible);
	return (
		<ScrollView
			contentInsetAdjustmentBehavior={nativeHeaderContentInset}
			contentContainerStyle={[styles.content, { paddingBottom: styles.content.padding + (isKeyboardVisible ? 0 : bottom) }]}>
			{children}
		</ScrollView>
	);
};

const LoadingIndicator = ({ loading }: { loading: boolean }) => {
	if (loading) {
		return <ActivityIndicator absolute size='large' />;
	}
	return null;
};

// A UIKit modal is not a message, but the shared media components it can render
// (ImageContainer -> Button -> Touchable) assume a per-message context. Provide an
// empty one: no long-press target, no id-scoped cache. Images still load via the
// user/baseUrl the media hooks now read from redux. Routed through `unknown` (the repo's convention for
// fake TAnyMessageModel fixtures) so the cast reads as intentional, not a real message.
const EMPTY_MESSAGE = {} as unknown as TAnyMessageModel;

class ModalBlockView extends Component<IModalBlockViewProps, IModalBlockViewState> {
	private submitting: boolean;

	private closed = false;

	private values: IValues;

	private writes = 0;

	private lastWrite: Record<string, number> = {};

	static navigationOptions = ({ route }: Pick<IModalBlockViewProps, 'route'>) => {
		const data = route.params?.data;
		const { view } = data;
		const { title } = view;
		return {
			title: textParser([title]),
			gestureEnabled: false
		};
	};

	constructor(props: IModalBlockViewProps) {
		super(props);
		this.submitting = false;
		const data = props.route.params?.data;
		this.values = data.view.blocks
			.flatMap((block: any) => (block?.type === 'conditional' && Array.isArray(block.render) ? block.render : [block]))
			.filter(filterInputFields)
			.map(mapElementToState)
			.reduce(reduceState, {});
		this.state = {
			data,
			loading: false
		};
		this.setHeader();
	}

	componentDidMount() {
		const { data } = this.state;
		const { viewId } = data;
		EventEmitter.addEventListener(viewId, this.handleUpdate);
	}

	componentDidUpdate(prevProps: IModalBlockViewProps) {
		const { navigation, route } = this.props;
		const oldData = prevProps.route.params?.data ?? {};
		const newData = route.params?.data ?? {};
		if (oldData.triggerId !== newData.triggerId) {
			navigation.replace('ModalBlockView', { data: newData });
		}
	}

	componentWillUnmount() {
		this.closed = true;
		const { data } = this.state;
		const { viewId } = data;
		EventEmitter.removeListener(viewId, this.handleUpdate);
	}

	setHeader = () => {
		const { data } = this.state;
		const { navigation } = this.props;
		const { view } = data;
		const { title, close, submit } = view;
		navigation.setOptions({
			title: textParser([title]),
			...headerLeftActions(close ? [{ label: textParser([close.text]), testID: 'close-modal-uikit', onPress: this.cancel }] : []),
			...headerRightActions(
				submit ? [{ label: textParser([submit.text]), testID: 'submit-modal-uikit', onPress: this.submit }] : []
			)
		});
	};

	close = () => {
		if (this.closed) {
			return;
		}
		this.closed = true;
		this.props.navigation.goBack();
	};

	handleUpdate = ({ type, ...data }: { type: TModalAction }) => {
		if (type === ModalActions.CLOSE) {
			this.close();
		} else if (type === ModalActions.ERRORS) {
			const { errors }: any = data;
			this.setState({ errors });
		} else {
			this.setState({ data }, this.setHeader);
		}
	};

	cancel = async () => {
		const { data } = this.state;
		const { appId, viewId, view } = data;

		this.close();

		try {
			await triggerCancel({
				appId,
				viewId,
				view: {
					...view,
					id: viewId,
					state: groupStateByBlockId(this.values)
				},
				isCleared: true
			});
		} catch (e) {
			// do nothing
		}
	};

	submit = async () => {
		const { data } = this.state;
		if (this.submitting || this.closed) {
			return;
		}

		this.submitting = true;

		const { appId, viewId } = data;
		this.setState({ loading: true });
		try {
			const shouldClose = await triggerSubmitView({
				viewId,
				appId,
				payload: {
					view: {
						id: viewId,
						state: groupStateByBlockId(this.values)
					}
				}
			});
			if (shouldClose) {
				this.close();
			}
		} catch (e) {
			// do nothing
		}

		this.submitting = false;
		this.setState({ loading: false });
	};

	action = async ({ actionId, value, blockId }: IActions) => {
		const started = ++this.writes;
		const { data } = this.state;
		const { mid, appId, viewId } = data;
		const shouldClose = await triggerBlockAction({
			container: {
				type: ContainerTypes.VIEW,
				id: viewId
			},
			actionId,
			appId,
			value,
			blockId,
			mid
		});
		if (shouldClose) {
			this.close();
			return;
		}
		if ((this.lastWrite[actionId] ?? 0) > started) {
			return;
		}
		this.writeValue({ actionId, value, blockId }, started);
	};

	changeState = (change: IActions) => this.writeValue(change, ++this.writes);

	writeValue = ({ actionId, value, blockId = 'default' }: IActions, write: number) => {
		this.lastWrite[actionId] = write;
		this.values[actionId] = {
			blockId,
			value
		};
		this.setState({});
	};

	render() {
		const { data, loading, errors } = this.state;
		const { language } = this.props;
		const { values } = this;
		const { view } = data;
		const { blocks } = view;
		const submitOnEnter = countImplicitSubmissionFields(blocks) === 1 ? this.submit : undefined;
		// Key must change when block structure changes so the tree remounts and hook count matches.
		// Kept stable when only form values change (typing) so the input keeps focus.
		const modalKey = `${data.viewId}-${blocks.length}-${blocks
			.map((b: any, index: number) => `${b.blockId || b.type}-${index}-${blockShape(b)}`)
			.join('-')}`;
		return (
			<KeyboardView>
				<InsetScrollView>
					<Fragment key={modalKey}>
						<A11yGateProvider>
							<MessageRoomProvider>
								<MessageProvider item={EMPTY_MESSAGE}>
									<ModalBlockWithContext
										action={this.action}
										state={this.changeState}
										{...data}
										blocks={blocks}
										errors={errors}
										language={language}
										values={values}
										submitOnEnter={submitOnEnter}
									/>
								</MessageProvider>
							</MessageRoomProvider>
						</A11yGateProvider>
					</Fragment>
				</InsetScrollView>
				<LoadingIndicator loading={loading} />
			</KeyboardView>
		);
	}
}

const mapStateToProps = (state: IApplicationState) => ({
	language: state.login.user.language as string
});

export default connect(mapStateToProps)(ModalBlockView);
