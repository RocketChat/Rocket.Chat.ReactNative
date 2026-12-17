import { type IMessage } from '~/definitions/IMessage';
import { getSingleMessage as getSingleMessageService } from '../services/restApi';

const getSingleMessage = async (messageId: string): Promise<IMessage> => {
	const result = await getSingleMessageService(messageId);
	if (!result.success) {
		return Promise.reject();
	}
	return result.message;
};

export default getSingleMessage;
