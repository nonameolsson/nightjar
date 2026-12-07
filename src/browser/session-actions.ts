// The Session page's half of the Fleet's actions (`sessionActionsHtml` in src/ui-session-actions.ts): a press posts the action to the page's own server, Stop and Give the Go after a second press as on the Fleet, and the result says how it went. The buttons are found anew each time, and drawn again when a push brings the head (`head-drawn`), so a press waiting for its second keeps waiting across it.
// Stop ends a running Session and Give the Go starts paid work, so each asks for a second press
const SACT_ASK: Readonly<Record<string, string>> = { stop: 'Stop it?', giveGo: 'Give the Go?' };
// the action pressed once and waiting for its second press, whether a press is in flight, and what the last one said
let sactArmed: string | null = null;
let sactBusy = false;
let sactResult: { ok: boolean; text: string } | null = null;
function sactShow(): void {
	for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-saction]')) {
		const action = b.dataset.saction as string;
		const armed = sactArmed === action;
		b.dataset.armed = String(armed);
		b.textContent = (armed ? SACT_ASK[action] : SACT_BUTTON[action]) ?? '';
		b.disabled = sactBusy;
	}
	for (const out of document.querySelectorAll<HTMLElement>('[data-sresult]')) {
		out.hidden = sactResult === null;
		out.textContent = sactResult === null ? '' : sactResult.text;
		out.dataset.ok = sactResult === null ? '' : String(sactResult.ok);
	}
}
async function sactAct(button: HTMLElement): Promise<void> {
	const action = button.dataset.saction as string;
	if (!SACT_DONE[action]) return;
	sactBusy = true;
	sactResult = { ok: true, text: 'Working' };
	sactShow();
	let result: { ok: boolean; text: string };
	try {
		const res = await fetch(
			ACTION_PATH + action + '?feature=' + encodeURIComponent(button.dataset.starget as string),
			{ method: 'POST' }
		);
		let said = '';
		try {
			said = ((await res.json()) as { why?: string }).why || '';
		} catch {}
		result = res.ok
			? { ok: true, text: SACT_DONE[action] }
			: {
					ok: false,
					text:
						(SACT_FAILED[action] as string) +
						': ' +
						(said || 'the page answered ' + String(res.status))
				};
	} catch {
		result = { ok: false, text: (SACT_FAILED[action] as string) + ': the page did not answer' };
	}
	sactResult = result;
	sactBusy = false;
	sactShow();
}
// a click anywhere: on an action it arms or posts it, and anywhere else it calls off a press waiting for its second; true when it was an action
function sactClick(t: EventTarget | null): boolean {
	const el = t as Element | null;
	const act = el && el.closest ? el.closest<HTMLElement>('button[data-saction]') : null;
	const action = act ? (act.dataset.saction as string) : null;
	const confirmed = sactArmed !== null && sactArmed === action;
	if (sactArmed !== null) {
		sactArmed = null;
		sactShow();
	}
	if (!act || sactBusy) return false;
	if (action !== null && SACT_ASK[action] && !confirmed) {
		sactArmed = action;
		sactShow();
	} else void sactAct(act);
	return true;
}
document.addEventListener('click', (e) => {
	sactClick(e.target);
});
{
	const panels = document.getElementById('panels');
	if (panels) panels.addEventListener('head-drawn', sactShow);
}
