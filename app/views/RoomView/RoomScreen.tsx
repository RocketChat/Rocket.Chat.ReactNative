import { useRef } from 'react';
import { useStore } from 'zustand';

import { useTheme } from '~/theme';
import SafeAreaView from '~/containers/SafeAreaView';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import JoinCode from './components/JoinCode';
import { type IJoinCode, type IRoomScreenProps } from './definitions';
import { RoomProviders } from './components/RoomProviders';
import { RoomAnnouncementBanner } from './components/RoomAnnouncementBanner';
import { RoomAnnouncementOverlay } from './components/RoomAnnouncementOverlay';
import { RoomBodyFocusAnchor } from './components/RoomBodyFocusAnchor';
import { RoomFooter } from './components/RoomFooter/RoomFooter';
import { RoomMessageActions } from './components/RoomMessageActions';
import { RoomMessageList } from './components/RoomMessageList';
import { RoomUploadProgress } from './components/RoomUploadProgress';
import { RoomStoreContext } from './stores/RoomStoreContext';
import { getRoomTitle } from '~/lib/methods/helpers/getRoomTitle';
import { LastSeenContext, RoomScreenContext } from './stores/RoomScreenContext';
import { useRoomMessaging } from './hooks/useRoomMessaging';
import { useRoomSubscription } from './hooks/useRoomSubscription';
import { useRoomAudioLifecycle } from './hooks/useRoomAudioLifecycle';
import { useRoomRemoved } from './hooks/useRoomRemoved';
import { useOmnichannelPermissions } from './hooks/useOmnichannelPermissions';
import { useInAppFeedback } from './hooks/useInAppFeedback';
import { useRoomTopInset } from './hooks/useRoomTopInset';
import { RoomTopInsetContext } from './stores/RoomTopInsetContext';
import { hasNativeHeaderBar } from '~/lib/methods/helpers/deviceInfo';

const RoomScreen = ({ route, rid, t, tmid, roomStore, ready }: IRoomScreenProps) => {
	const { colors } = useTheme();
	const isMasterDetail = useMasterDetail();

	const roomTitle = useStore(roomStore, s => getRoomTitle(s.room));
	const roomUserId = useStore(roomStore, s => s.roomUserId);
	const roomRid = useStore(roomStore, s => s.room.rid);
	const roomType = useStore(roomStore, s => s.room.t);

	const {
		messageActionStore,
		roomScreen,
		messageComposerRef,
		listContainerRef,
		listRef,
		messageActionsRef,
		messageErrorActionsRef,
		onThreadPress,
		sendMessage,
		jumpToMessage,
		cancelWaitingJumps,
		closeEmojiAndAction,
		errorActionsShow,
		onMessageLongPress,
		onEditInit,
		onEditCancel,
		onEditRequest,
		onQuoteInit,
		onRemoveQuoteMessage,
		onReactionInit,
		onReactionPress,
		onReplyInit
	} = useRoomMessaging({
		rid,
		t,
		tmid,
		roomStore,
		ready,
		roomUserId,
		quoteMessageId: route.params?.messageId
	});
	useRoomSubscription(rid, tmid);
	useRoomAudioLifecycle(rid, tmid);
	useRoomRemoved(rid, isMasterDetail, roomStore);
	useInAppFeedback();
	useOmnichannelPermissions({ rid, t, roomStore });

	const { headerHeight, topInset, onBannerLayout } = useRoomTopInset();
	const showsAnnouncement = !tmid;

	const joinCodeRef = useRef<IJoinCode | null>(null);
	const onJoin = () => {
		roomStore.getState().join();
	};

	return (
		<RoomStoreContext.Provider value={roomStore}>
			<RoomScreenContext.Provider value={roomScreen}>
				<RoomProviders
					store={messageActionStore}
					rid={roomRid}
					t={roomType}
					roomTitle={roomTitle}
					tmid={tmid}
					sharing={false}
					onRemoveQuoteMessage={onRemoveQuoteMessage}
					editCancel={onEditCancel}
					editRequest={onEditRequest}
					onSendMessage={sendMessage}>
					<RoomBodyFocusAnchor>
						<SafeAreaView style={{ backgroundColor: colors.surfaceRoom }} testID='room-view' onTouchStart={cancelWaitingJumps}>
							{showsAnnouncement && !hasNativeHeaderBar ? <RoomAnnouncementBanner /> : null}
							<RoomTopInsetContext.Provider value={topInset}>
								<LastSeenContext.Provider value={roomScreen.lastSeen}>
									<RoomMessageList
										tmid={tmid}
										listContainerRef={listContainerRef}
										listRef={listRef}
										onLongPress={onMessageLongPress}
										onThreadPress={onThreadPress}
										onReactionPress={onReactionPress}
										sendMessage={sendMessage}
										jumpToMessage={jumpToMessage}
										closeEmojiAndAction={closeEmojiAndAction}
										reactionInit={onReactionInit}
										errorActionsShow={errorActionsShow}
									/>
								</LastSeenContext.Provider>
							</RoomTopInsetContext.Provider>
							{showsAnnouncement && hasNativeHeaderBar ? (
								<RoomAnnouncementOverlay top={headerHeight} onLayout={onBannerLayout} />
							) : null}
							<RoomFooter messageComposerRef={messageComposerRef} joinCodeRef={joinCodeRef} ready={ready} />
							<RoomMessageActions
								tmid={tmid}
								messageActionsRef={messageActionsRef}
								messageErrorActionsRef={messageErrorActionsRef}
								editInit={onEditInit}
								replyInit={onReplyInit}
								quoteInit={onQuoteInit}
								reactionInit={onReactionInit}
								onReactionPress={onReactionPress}
								jumpToMessage={jumpToMessage}
							/>
							<RoomUploadProgress />
							<JoinCode ref={joinCodeRef} onJoin={onJoin} rid={roomRid} t={roomType} />
						</SafeAreaView>
					</RoomBodyFocusAnchor>
				</RoomProviders>
			</RoomScreenContext.Provider>
		</RoomStoreContext.Provider>
	);
};

export default RoomScreen;
