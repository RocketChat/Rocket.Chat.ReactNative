import { render, screen } from '@testing-library/react-native';
import { Text, View } from 'react-native';

import MessageSeparator from '../MessageSeparator';
import { formatLongDate } from '~/lib/dayjs';
import I18n from '~/i18n';
import { themes } from '~/lib/constants/colors';

const ts = new Date('2026-08-11T12:00:00Z');
const { strokeError, strokeExtraLight, fontDanger } = themes.light;

const renderedTexts = () => screen.UNSAFE_getAllByType(Text).map(node => node.props.children);
const lineColors = () =>
	screen
		.UNSAFE_getAllByType(View)
		.map(node => [node.props.style].flat(Infinity).find(style => style && 'height' in style && style.height === 1) && node)
		.filter(Boolean)
		.map(node => Object.assign({}, ...[node!.props.style].flat(Infinity)).backgroundColor);

describe('MessageSeparator', () => {
	it('renders nothing without a date or unread mark', () => {
		render(<MessageSeparator ts={null} />);
		expect(screen.toJSON()).toBeNull();
	});

	it('keeps the date pill between two red lines and puts the unread label at the end', () => {
		render(<MessageSeparator ts={ts} unread />);

		expect(renderedTexts()).toEqual([formatLongDate(ts), I18n.t('unread_messages')]);
		expect(lineColors()).toEqual([strokeError, strokeError]);
		expect(screen.getByText(I18n.t('unread_messages'))).toHaveStyle({ color: fontDanger, fontSize: 12 });
	});

	it('renders a red line ending in the unread label when there is no date', () => {
		render(<MessageSeparator ts={null} unread />);

		expect(renderedTexts()).toEqual([I18n.t('unread_messages')]);
		expect(lineColors()).toEqual([strokeError]);
	});

	it('renders the plain date separator when the date is not unread', () => {
		render(<MessageSeparator ts={ts} />);

		expect(renderedTexts()).toEqual([formatLongDate(ts)]);
		expect(lineColors()).toEqual([strokeExtraLight, strokeExtraLight]);
	});
});
