import { type TAnyMessageModel } from '~/definitions/IMessage';

export const toListData = (newestFirst: TAnyMessageModel[]): TAnyMessageModel[] => newestFirst.toReversed();

export const toListIndex = (newestFirstIndex: number, length: number): number => length - 1 - newestFirstIndex;
