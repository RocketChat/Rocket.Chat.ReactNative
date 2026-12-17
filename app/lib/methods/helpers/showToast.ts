import { LISTENER } from '~/containers/Toast';
import { emitter } from './emitter';

export const showToast = (message: string): void => emitter.emit(LISTENER, { message });
