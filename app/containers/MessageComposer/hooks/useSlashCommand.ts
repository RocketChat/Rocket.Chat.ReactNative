import { Q } from '@nozbe/watermelondb';

import I18n from '~/i18n';
import { withTriggerId } from '~/lib/apps/actions';
import database from '~/lib/database';
import { useSetting } from '~/lib/hooks/useSetting';
import { showErrorAlert } from '~/lib/methods/helpers/info';
import log from '~/lib/methods/helpers/log';
import { runSlashCommand } from '~/lib/services/restApi';
import { isTwoFactorCancelled } from '~/lib/services/twoFactor/twoFactorCancelled';
import { useComposerRid, useComposerTmid } from '../ComposerStore';

const NATIVE_CLEAR_DURATION = 300;
const SLASH_COMMAND = /^\/(\S+)([\s\S]*)/;

export const useSlashCommand = (returnTextToComposer: (text: string) => void) => {
	const rid = useComposerRid();
	const tmid = useComposerTmid();
	const allowsUnrecognizedCommands = useSetting('Message_AllowUnrecognizedSlashCommand') !== false;

	const returnTextAfterNativeClear = (text: string) => setTimeout(() => returnTextToComposer(text), NATIVE_CLEAR_DURATION);

	return async (text: string): Promise<boolean> => {
		const slashCommand = SLASH_COMMAND.exec(text);
		if (!rid || !slashCommand) {
			return false;
		}

		const [, command, params] = slashCommand;
		try {
			const commands = database.active.get('slash_commands');
			const [knownCommand] = await commands.query(Q.where('id', command)).fetch();
			if (!knownCommand) {
				const areCommandsLoaded = (await commands.query().fetchCount()) > 0;
				if (allowsUnrecognizedCommands || !areCommandsLoaded) {
					return false;
				}
				returnTextAfterNativeClear(text);
				showErrorAlert(I18n.t('No_such_command', { command }));
				return true;
			}
			await withTriggerId(knownCommand.appId, triggerId => runSlashCommand(command, rid, params.trim(), triggerId, tmid));
		} catch (e) {
			returnTextAfterNativeClear(text);
			if (!isTwoFactorCancelled(e)) {
				log(e);
				showErrorAlert(I18n.t('Something_went_wrong_while_executing_command', { command }));
			}
		}
		return true;
	};
};
