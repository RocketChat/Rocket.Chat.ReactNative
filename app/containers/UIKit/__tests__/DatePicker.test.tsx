import vm from 'vm';

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BlockContext } from '@rocket.chat/ui-kit';

import dayjs from '~/lib/dayjs';
import { DatePicker, parseCalendarDate } from '../DatePicker';
import { type IElement } from '../interfaces';

const mockPickerProps: { current: any } = { current: null };

jest.mock('@react-native-community/datetimepicker', () => {
	const { View } = jest.requireActual('react-native');
	const MockPicker = (props: any) => {
		mockPickerProps.current = props;
		return <View testID='mock-datetimepicker' />;
	};
	return { __esModule: true, default: MockPicker };
});

const ZONES = [
	'UTC',
	'America/Sao_Paulo',
	'America/Los_Angeles',
	'Pacific/Pago_Pago',
	'Asia/Tokyo',
	'Pacific/Kiritimati',
	'America/Santiago'
];

const DAYS_SKIPPED_BY_ZONE_JUMPS: Record<string, string[]> = { 'Pacific/Kiritimati': ['1994-12-31'] };

const realEnv: NodeJS.ProcessEnv = vm.runInThisContext('process.env');
const originalTZ = realEnv.TZ;
const setZone = (zone: string | undefined) => {
	if (zone === undefined) {
		delete realEnv.TZ;
	} else {
		realEnv.TZ = zone;
	}
	process.env.TZ = zone;
};

afterEach(() => {
	setZone(originalTZ);
	mockPickerProps.current = null;
});

const element = (initialDate?: string): IElement =>
	({
		type: 'datepicker',
		actionId: 'due',
		...(initialDate ? { initialDate } : {})
	}) as IElement;

const renderPicker = ({ initialDate, value, action = jest.fn().mockResolvedValue(true) }: any) =>
	render(
		<DatePicker
			element={element(initialDate)}
			language='en'
			action={action}
			context={BlockContext.FORM}
			loading={false}
			value={value}
			error=''
		/>
	);

const expectedText = (y: number, m: number, d: number) => new Date(y, m, d).toLocaleDateString('en');

const ymd = (s: string) => s.split('-').map(Number) as [number, number, number];

const expectLocalDay = (date: Date, s: string) => {
	const [y, m, d] = ymd(s);
	expect([date.getFullYear(), date.getMonth() + 1, date.getDate()]).toEqual([y, m, d]);
};

const expectLocalMidnight = (date: Date, s: string) => {
	expectLocalDay(date, s);
	expect([date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds()]).toEqual([0, 0, 0, 0]);
};

const openPicker = () => {
	fireEvent.press(screen.getByText(/\d/));
};

describe('UIKit DatePicker', () => {
	test('shows initialDate as that calendar day in America/Sao_Paulo', () => {
		setZone('America/Sao_Paulo');
		renderPicker({ initialDate: '2026-01-15' });
		expect(screen.getByText(expectedText(2026, 0, 15))).toBeTruthy();
	});

	test.each(['America/Los_Angeles', 'Pacific/Pago_Pago', 'Asia/Tokyo', 'Pacific/Kiritimati', 'UTC'])(
		'shows initialDate as that calendar day in %s',
		zone => {
			setZone(zone);
			renderPicker({ initialDate: '2026-01-15' });
			expect(screen.getByText(expectedText(2026, 0, 15))).toBeTruthy();
		}
	);

	test('shows value as that calendar day when there is no initialDate (America/Sao_Paulo)', () => {
		setZone('America/Sao_Paulo');
		renderPicker({ value: '2026-01-15' });
		expect(screen.getByText(expectedText(2026, 0, 15))).toBeTruthy();
	});

	test('initialDate wins over value', () => {
		setZone('America/Sao_Paulo');
		renderPicker({ initialDate: '2026-01-15', value: '2026-03-20' });
		expect(screen.getByText(expectedText(2026, 0, 15))).toBeTruthy();
		expect(screen.queryByText(expectedText(2026, 2, 20))).toBeNull();
	});

	test('the native picker receives a value on the initial calendar day', () => {
		setZone('America/Sao_Paulo');
		renderPicker({ initialDate: '2026-01-15' });
		openPicker();
		expect(mockPickerProps.current).not.toBeNull();
		expectLocalMidnight(mockPickerProps.current.value, '2026-01-15');
	});

	test('picking a date sends the picked local day as YYYY-MM-DD', async () => {
		setZone('America/Sao_Paulo');
		const action = jest.fn().mockResolvedValue(true);
		renderPicker({ initialDate: '2026-01-15', action });
		openPicker();
		const picked = new Date(2026, 1, 20, 23, 30);
		await act(async () => mockPickerProps.current.onChange({ nativeEvent: { timestamp: picked.getTime() } }, picked));
		expect(action).toHaveBeenCalledWith({ value: '2026-02-20' });
	});

	describe('parseCalendarDate', () => {
		test.each(['2026-01-01', '2025-12-31', '2024-02-29'])('%s in America/Sao_Paulo is local midnight of that day', s => {
			setZone('America/Sao_Paulo');
			const result = parseCalendarDate(s);
			expectLocalMidnight(result, s);
			expect(dayjs(result).format('YYYY-MM-DD')).toBe(s);
		});

		test.each([
			['America/Sao_Paulo', '2018-11-04'],
			['America/Santiago', '2022-09-11']
		])('DST-gap day in %s (%s) stays on the same calendar day', (zone, s) => {
			setZone(zone);
			const result = parseCalendarDate(s);
			expectLocalDay(result, s);
			expect(dayjs(result).format('YYYY-MM-DD')).toBe(s);
		});

		test('year 0050 is not shifted into the 1900s', () => {
			setZone('America/Sao_Paulo');
			const result = parseCalendarDate('0050-06-01');
			expect(result.getFullYear()).toBe(50);
			expect(result.getMonth()).toBe(5);
			expect(result.getDate()).toBe(1);
		});

		test.each(['Asia/Tokyo', 'Pacific/Kiritimati'])('2026-01-15 in %s is local midnight of that day', zone => {
			setZone(zone);
			expectLocalMidnight(parseCalendarDate('2026-01-15'), '2026-01-15');
		});

		test('a leap day in year 0000 keeps its day', () => {
			setZone('America/Sao_Paulo');
			expectLocalMidnight(parseCalendarDate('0000-02-29'), '0000-02-29');
		});

		test.each([
			'2026-01-15T10:00:00.000Z',
			'2026-13-01',
			'2026-00-10',
			'2026-01-00',
			'2026-02-30',
			'2023-02-29',
			' 2026-01-15',
			'2026-01-15\n',
			'x2026-01-15',
			'12026-01-15',
			'26-01-15',
			'5-01-15',
			'',
			undefined
		])('%p is not a YYYY-MM-DD calendar day, so it parses as new Date(input)', input => {
			setZone('America/Sao_Paulo');
			expect(parseCalendarDate(input).getTime()).toEqual(new Date(input as string).getTime());
		});

		test('the component shows an ISO timestamp as new Date(input) would', () => {
			setZone('America/Sao_Paulo');
			const input = '2026-01-15T10:00:00.000Z';
			renderPicker({ initialDate: input });
			expect(screen.getByText(new Date(input).toLocaleDateString('en'))).toBeTruthy();
		});
	});

	test('every day 1900-01-01..2100-12-31 parses to its own local calendar day in every zone', () => {
		const pad = (n: number, w: number) => String(n).padStart(w, '0');
		const days: string[] = [];
		for (let t = Date.UTC(1900, 0, 1); t <= Date.UTC(2100, 11, 31); t += 86400000) {
			const u = new Date(t);
			days.push(`${pad(u.getUTCFullYear(), 4)}-${pad(u.getUTCMonth() + 1, 2)}-${pad(u.getUTCDate(), 2)}`);
		}
		expect(days).toHaveLength(73414);

		const failures: string[] = [];
		for (const zone of ZONES) {
			setZone(zone);
			const skip = new Set(DAYS_SKIPPED_BY_ZONE_JUMPS[zone] ?? []);
			for (const s of days) {
				if (skip.has(s)) continue;
				const [y, m, d] = ymd(s);
				let result: Date;
				try {
					result = parseCalendarDate(s);
				} catch (e) {
					failures.push(`${zone} ${s}: threw ${(e as Error).message}`);
					break;
				}
				const got = [result.getFullYear(), result.getMonth() + 1, result.getDate()];
				if (got[0] !== y || got[1] !== m || got[2] !== d) {
					failures.push(`${zone} ${s}: local day ${got.join('-')}`);
				} else if (dayjs(result).format('YYYY-MM-DD') !== s) {
					failures.push(`${zone} ${s}: dayjs ${dayjs(result).format('YYYY-MM-DD')}`);
				}
			}
		}
		expect({ count: failures.length, first: failures.slice(0, 5) }).toEqual({ count: 0, first: [] });
	});
});
