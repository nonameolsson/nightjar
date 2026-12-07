// The Fleet's own actions on a Session's Build, in the Session page's header (docs/adr/0021): Stop, Give the Go and Take over, offered on the Builds the Fleet's line offers them on (`buildActions`, src/ui-fleet-actions.ts) and posted to the same write the Fleet's lines post to, `POST /fleet/<action>?feature=<id>`, which checks each press again and refuses one from another site. The page adds no write of its own.
import { browserScript, serverValues } from './browser-script.js';
import { escapeHtml as escape } from './markdown.js';
import { ACTION_PATH, ACTION_WORDS, FLEET_ACTIONS, type FleetAction } from './ui-fleet-actions.js';
import { idText } from './view-text.js';

// The buttons, one for each action offered on the Session's Build, Stop last; nothing where none is offered
export function sessionActionsHtml(feature: string, actions: readonly FleetAction[]): string {
	if (actions.length === 0) return '';
	const id = escape(idText(feature));
	const buttons = actions
		.map(
			(a) =>
				`<button type="button" class="fact${a === 'stop' ? ' stop' : ''}" data-saction="${a}" data-starget="${escape(feature)}" aria-label="${ACTION_WORDS[a].button} ${id}" title="${ACTION_WORDS[a].hint}">${ACTION_WORDS[a].button}</button>`
		)
		.join(' ');
	return `<div class="sactions" role="group" aria-label="Actions on the Build of ${id}">${buttons}</div>`;
}

// Where a press's result shows: outside the head, which a running Session's push draws again, so what a press said stays when its button goes
export const SESSION_ACTION_RESULT =
	'<p class="fresult sresult" data-sresult role="status" hidden></p>';

// The page script's half, src/browser/session-actions.ts, with the words of each action and where a press posts written ahead of it.
export const SESSION_ACTIONS_SCRIPT =
	serverValues({
		SACT_DONE: Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].done])),
		SACT_FAILED: Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].failed])),
		SACT_BUTTON: Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].button])),
		ACTION_PATH
	}) + browserScript('session-actions');
