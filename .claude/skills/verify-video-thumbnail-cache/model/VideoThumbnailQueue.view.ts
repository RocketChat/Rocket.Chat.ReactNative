type TVars = {
	stage: Record<string, string>;
	waitingExtractions: Record<string, string>;
};

export const title = 'Video thumbnail extraction queue';

export const state = (vars: TVars) => {
	const running = Object.keys(vars.stage).filter(task => vars.stage[task] === 'running').length;
	const waiting = Object.keys(vars.waitingExtractions).length;
	return `${running} extracting, ${waiting} waiting`;
};

const STEP_LABELS: Record<string, string> = {
	RunOnScreenFirst: 'a thumbnail request joins the queue',
	TaskSettles: 'an extraction settles and the next one starts',
	MessageScrollsOnOrOffScreen: 'a waiting message scrolls on or off screen',
	Done: 'nothing left to do'
};

export const step = (action: string) => STEP_LABELS[action.split('(')[0]] ?? action;
