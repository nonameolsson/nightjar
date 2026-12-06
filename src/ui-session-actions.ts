// The Fleet's own actions on a Session's Build, in the Session page's header (docs/adr/0021): Stop, Give the Go and Take over, offered on the Builds the Fleet's line offers them on (`buildActions`, src/ui-fleet-actions.ts) and posted to the same write the Fleet's lines post to, `POST /fleet/<action>?feature=<id>`, which checks each press again and refuses one from another site. The page adds no write of its own.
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

// The page script's half: a press posts the action to the page's own server, Stop and Give the Go after a second press as on the Fleet, and the result says how it went. The buttons are found anew each time, and drawn again when a push brings the head (`head-drawn`), so a press waiting for its second keeps waiting across it.
export const SESSION_ACTIONS_SCRIPT = `
const SACT_DONE = ${JSON.stringify(Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].done])))};
const SACT_FAILED = ${JSON.stringify(Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].failed])))};
const SACT_BUTTON = ${JSON.stringify(Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].button])))};
// Stop ends a running Session and Give the Go starts paid work, so each asks for a second press
const SACT_ASK = { stop: 'Stop it?', giveGo: 'Give the Go?' };
// the action pressed once and waiting for its second press, whether a press is in flight, and what the last one said
let sactArmed = null;
let sactBusy = false;
let sactResult = null;
function sactShow() {
	for (const b of document.querySelectorAll('button[data-saction]')) {
		const armed = sactArmed === b.dataset.saction;
		b.dataset.armed = String(armed);
		b.textContent = armed ? SACT_ASK[b.dataset.saction] : SACT_BUTTON[b.dataset.saction];
		b.disabled = sactBusy;
	}
	for (const out of document.querySelectorAll('[data-sresult]')) {
		out.hidden = sactResult === null;
		out.textContent = sactResult === null ? '' : sactResult.text;
		out.dataset.ok = sactResult === null ? '' : String(sactResult.ok);
	}
}
async function sactAct(button) {
	const action = button.dataset.saction;
	if (!SACT_DONE[action]) return;
	sactBusy = true;
	sactResult = { ok: true, text: 'Working' };
	sactShow();
	let result;
	try {
		const res = await fetch('${ACTION_PATH}' + action + '?feature=' + encodeURIComponent(button.dataset.starget), { method: 'POST' });
		let said = '';
		try { said = (await res.json()).why || ''; } catch {}
		result = res.ok
			? { ok: true, text: SACT_DONE[action] }
			: { ok: false, text: SACT_FAILED[action] + ': ' + (said || 'the page answered ' + res.status) };
	} catch (fault) {
		result = { ok: false, text: SACT_FAILED[action] + ': the page did not answer' };
	}
	sactResult = result;
	sactBusy = false;
	sactShow();
}
// a click anywhere: on an action it arms or posts it, and anywhere else it calls off a press waiting for its second; true when it was an action
function sactClick(t) {
	const act = t && t.closest ? t.closest('button[data-saction]') : null;
	const action = act ? act.dataset.saction : null;
	const confirmed = sactArmed !== null && sactArmed === action;
	if (sactArmed !== null) {
		sactArmed = null;
		sactShow();
	}
	if (!act || sactBusy) return false;
	if (SACT_ASK[action] && !confirmed) {
		sactArmed = action;
		sactShow();
	} else sactAct(act);
	return true;
}
document.addEventListener('click', (e) => { sactClick(e.target); });
{
	const panels = document.getElementById('panels');
	if (panels) panels.addEventListener('head-drawn', sactShow);
}
`;
