import { type ReactElement, useEffect, useState } from 'react';

import * as List from '~/containers/List';
import { getRoomTypeIconName } from '~/containers/RoomTypeIcon/roomTypeIconName';
import { type SubscriptionType } from '~/definitions/ISubscription';
import { type RoomType } from '~/definitions/IRoom';
import { getSubscriptionByRoomId } from '~/lib/database/services/Subscription';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { getRoomTitle } from '~/lib/methods/helpers/getRoomTitle';
import { goRoom } from '~/lib/methods/helpers/goRoom';
import log from '~/lib/methods/helpers/log';
import { getRoomInfo } from '~/lib/services/restApi';

interface IParentRoom {
	rid: string;
	t: SubscriptionType | RoomType;
	name?: string;
	fname?: string;
	prid?: string;
	teamMain?: boolean;
	joinCodeRequired?: boolean;
}

const loadParentRoom = async (prid: string): Promise<IParentRoom | null> => {
	const subscription = await getSubscriptionByRoomId(prid);
	if (subscription) {
		return subscription;
	}
	const result = await getRoomInfo(prid);
	if (!result.success) {
		return null;
	}
	const { room } = result;
	return {
		rid: room._id,
		t: room.t,
		name: room.name,
		fname: room.fname,
		prid: room.prid,
		teamMain: room.teamMain,
		joinCodeRequired: room.joinCodeRequired
	};
};

interface IParentRoomSection {
	prid?: string;
}

function ParentRoomSection({ prid }: IParentRoomSection): ReactElement | null {
	const isMasterDetail = useMasterDetail();
	const [parentRoom, setParentRoom] = useState<IParentRoom | null>(null);

	useEffect(() => {
		if (!prid) {
			return;
		}
		let isCurrent = true;
		loadParentRoom(prid)
			.then(room => {
				if (isCurrent) {
					setParentRoom(room);
				}
			})
			.catch(log);
		return () => {
			isCurrent = false;
		};
	}, [prid]);

	if (!prid || !parentRoom) {
		return null;
	}

	return (
		<List.Section>
			<List.Separator />
			<List.Item
				title='Go_to_main_channel'
				subtitle={getRoomTitle(parentRoom)}
				translateSubtitle={false}
				onPress={() => goRoom({ item: parentRoom, isMasterDetail })}
				testID='room-actions-parent-room'
				left={() => (
					<List.Icon
						name={getRoomTypeIconName({ type: parentRoom.t, teamMain: parentRoom.teamMain, isDiscussion: !!parentRoom.prid })}
					/>
				)}
				showActionIndicator
			/>
			<List.Separator />
		</List.Section>
	);
}

export default ParentRoomSection;
