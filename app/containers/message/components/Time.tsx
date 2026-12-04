import dayjs from '~/lib/dayjs';
import { AppText, type TAppTextProps } from '~/theme/tamagui/primitives';
import { useMessageField } from '../stores/MessageStore';
import { useTimeFormat } from '../stores/MessageRoomStore';

export const TimeText = (props: TAppTextProps) => <AppText textSize='sm' color='fontSecondaryInfo' {...props} />;

const MessageTime = () => {
	const ts = useMessageField(item => item.ts);
	const timeFormat = useTimeFormat();

	const time = dayjs(ts).format(timeFormat);

	return <TimeText>{time}</TimeText>;
};

export default MessageTime;
