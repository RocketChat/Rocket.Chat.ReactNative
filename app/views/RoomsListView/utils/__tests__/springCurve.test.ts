import { springCurve } from '../springCurve';

const criticallyDamped = { stiffness: 400, damping: 40, mass: 1 };
const underdamped = { stiffness: 400, damping: 8, mass: 1 };
const overdamped = { stiffness: 400, damping: 120, mass: 1 };

describe('springCurve', () => {
	it('starts at rest and ends on the target', () => {
		const { points } = springCurve(criticallyDamped);

		expect(points[0]).toBe(0);
		expect(points[points.length - 1]).toBe(1);
	});

	it('settles a critically damped spring when it is within a thousandth of the target', () => {
		const naturalFrequency = 20;
		const remaining = (ms: number) => Math.exp((-naturalFrequency * ms) / 1000) * (1 + (naturalFrequency * ms) / 1000);

		const { durationMs } = springCurve(criticallyDamped);

		expect(remaining(durationMs - 1)).toBeGreaterThanOrEqual(0.001);
		expect(remaining(durationMs)).toBeLessThan(0.001);
	});

	it('never passes the target when critically damped', () => {
		const { points } = springCurve(criticallyDamped);

		points.forEach((point, sample) => {
			expect(point).toBeLessThanOrEqual(1);
			expect(point).toBeGreaterThanOrEqual(points[Math.max(sample - 1, 0)]);
		});
	});

	it('overshoots the target when underdamped', () => {
		const { points } = springCurve(underdamped);

		expect(Math.max(...points)).toBeGreaterThan(1);
	});

	it('takes longer to settle when overdamped than when critically damped', () => {
		expect(springCurve(overdamped).durationMs).toBeGreaterThan(springCurve(criticallyDamped).durationMs);
	});
});
