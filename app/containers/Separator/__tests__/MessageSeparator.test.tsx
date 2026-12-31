import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import MessageSeparator from '../MessageSeparator';
import { formatLongDate } from '~/lib/dayjs';
import I18n from '~/i18n';

const ts = new Date('2026-08-11T12:00:00Z');

const renderedTexts = () => screen.UNSAFE_getAllByType(Text).map(node => node.props.children);

describe('MessageSeparator', () => {
	it('renders nothing without a date or unread mark', () => {
		render(<MessageSeparator ts={null} />);
		expect(screen.toJSON()).toBeNull();
	});

	it('puts the unread label after the date', () => {
		render(<MessageSeparator ts={ts} unread />);
		expect(renderedTexts()).toEqual([formatLongDate(ts), I18n.t('unread_messages')]);
	});

	it('renders only the unread label when there is no date', () => {
		render(<MessageSeparator ts={null} unread />);
		expect(renderedTexts()).toEqual([I18n.t('unread_messages')]);
	});

	it('renders only the date when it is not unread', () => {
		render(<MessageSeparator ts={ts} />);
		expect(renderedTexts()).toEqual([formatLongDate(ts)]);
	});
});
