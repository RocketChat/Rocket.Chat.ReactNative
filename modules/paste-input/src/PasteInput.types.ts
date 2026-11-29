import { type NativeSyntheticEvent, type ViewProps } from 'react-native';

export interface IPastedFile {
	uri: string;
	type: string;
	fileName: string;
	fileSize: number;
}

export type TPasteFilesEvent = NativeSyntheticEvent<{ files: IPastedFile[] }>;

export interface IPasteInputViewProps extends ViewProps {
	onPasteFiles?: (event: TPasteFilesEvent) => void;
}
