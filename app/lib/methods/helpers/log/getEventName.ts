import events from './events';

const eventNames: Record<string, string | undefined> = events;

export const getEventName = (key: string): string | undefined => eventNames[key];
