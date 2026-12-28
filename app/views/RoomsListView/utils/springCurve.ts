export interface ISpring {
	stiffness: number;
	damping: number;
	mass: number;
}

export interface ISpringCurve {
	durationMs: number;
	points: number[];
}

const SETTLED_DISTANCE = 0.001;
const LONGEST_SETTLE_MS = 3000;
const SAMPLE_COUNT = 24;

const springProgress = ({ stiffness, damping, mass }: ISpring) => {
	const naturalFrequency = Math.sqrt(stiffness / mass);
	const dampingRatio = damping / (2 * Math.sqrt(stiffness * mass));

	if (dampingRatio < 1) {
		const dampedFrequency = naturalFrequency * Math.sqrt(1 - dampingRatio * dampingRatio);
		const decay = dampingRatio * naturalFrequency;
		return (seconds: number) =>
			1 -
			Math.exp(-decay * seconds) *
				(Math.cos(dampedFrequency * seconds) + (decay / dampedFrequency) * Math.sin(dampedFrequency * seconds));
	}

	if (dampingRatio === 1) {
		return (seconds: number) => 1 - Math.exp(-naturalFrequency * seconds) * (1 + naturalFrequency * seconds);
	}

	const spread = naturalFrequency * Math.sqrt(dampingRatio * dampingRatio - 1);
	const slowRoot = -dampingRatio * naturalFrequency + spread;
	const fastRoot = -dampingRatio * naturalFrequency - spread;
	return (seconds: number) =>
		1 - (fastRoot * Math.exp(slowRoot * seconds) - slowRoot * Math.exp(fastRoot * seconds)) / (fastRoot - slowRoot);
};

const settleDurationMs = (progress: (seconds: number) => number) => {
	let lastUnsettledMs = 0;
	for (let ms = 1; ms <= LONGEST_SETTLE_MS; ms += 1) {
		if (Math.abs(1 - progress(ms / 1000)) >= SETTLED_DISTANCE) {
			lastUnsettledMs = ms;
		}
	}
	return lastUnsettledMs + 1;
};

export const springCurve = (spring: ISpring): ISpringCurve => {
	const progress = springProgress(spring);
	const durationMs = settleDurationMs(progress);
	const points = Array.from({ length: SAMPLE_COUNT + 1 }, (_, sample) =>
		sample === SAMPLE_COUNT ? 1 : progress((durationMs / 1000) * (sample / SAMPLE_COUNT))
	);
	return { durationMs, points };
};
