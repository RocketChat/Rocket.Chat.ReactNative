import { Q } from '@nozbe/watermelondb';

import I18n from '~/i18n';
import { withTriggerId } from '~/lib/apps/actions';
import database from '~/lib/database';
import { useSetting } from '~/lib/hooks/useSetting';
import { showErrorAlert } from '~/lib/methods/helpers/info';
import log from '~/lib/methods/helpers/log';
import { runSlashCommand } from '~/lib/services/restApi';
import { useComposerRid, useComposerTmid } from '../ComposerStore';

const SLASH_COMMAND = /^\/(\S+)([\s\S]*)/;

export const useSlashCommand = (returnTextToComposer: (text: string) => void) => {
	const rid = useComposerRid();
	const tmid = useComposerTmid();
	const allowsUnrecognizedCommands = useSetting('Message_AllowUnrecognizedSlashCommand') !== false;

	const rejectCommand = (text: string, message: string) => {
		returnTextToComposer(text);
		showErrorAlert(message);
	};

	return async (text: string): Promise<boolean> => {
		const slashCommand = SLASH_COMMAND.exec(text);
		if (!rid || !slashCommand) {
			return false;
		}

		const [, command, params] = slashCommand;
		try {
			const [knownCommand] = await database.active.get('slash_commands').query(Q.where('id', command)).fetch();
			if (!knownCommand) {
				if (allowsUnrecognizedCommands) {
					return false;
				}
				rejectCommand(text, I18n.t('No_such_command', { command }));
				return true;
			}
			await withTriggerId(knownCommand.appId, triggerId => runSlashCommand(command, rid, params.trim(), triggerId, tmid));
		} catch (e) {
			log(e);
			rejectCommand(text, I18n.t('Something_went_wrong_while_executing_command', { command }));
		}
		return true;
	};
};
