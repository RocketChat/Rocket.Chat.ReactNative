import { type ReactElement } from 'react';

import { Row } from '~/theme/tamagui/primitives';
import Edited from './Edited';
import Encrypted from './Encrypted';
import MessageError from './MessageError';
import Pinned from './Pinned';
import ReadReceipt from './ReadReceipt';
import Translated from './Translated';

const RightIcons = (): ReactElement => {
	return (
		<Row>
			<Pinned />
			<Encrypted />
			<Edited />
			<MessageError />
			<Translated />
			<ReadReceipt />
		</Row>
	);
};

export default RightIcons;
