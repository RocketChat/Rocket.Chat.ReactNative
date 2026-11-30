import { LISTENER, type TToastOutcome } from '~/containers/Toast';
import EventEmitter from './events';

export const showToast = (message: string, outcome?: TToastOutcome): void => EventEmitter.emit(LISTENER, { message, outcome });
