// The Feature page's replies to the person's Open issues (`yoursHtml` and `answerForm` in src/ui-logbook-map.ts, docs/adr/0054): the person picks a Choice on as many issues as they like, a note on each if they want, and the checklist's one Send button posts every pick not yet sent, each to the page's own server, which posts it as their reply on the pull request; it then says what it sent, or why one was not. A pick is pending while it is not the one sent (`data-was`) or its note changed: its line in the checklist says so, and the button counts them. A push draws the banner again (`head-drawn`): what the person picked and typed but has not sent, what the last send said, and the field they were in are put back, so a redraw never takes a half-made reply away; after a send, the next issue not yet answered opens.
// each form's unsent pick and note, by where it posts (`data-reply`)
const replyDrafts = new Map<string, { letter: string | null; note: string }>();
// what the last send said, until a redraw draws it again
let replyTold: { text: string; ok: boolean } | null = null;
// the form and field the person was in when the push came
let replyFocus: { form: string; field: string } | null = null;
// a send went out: the redraw it brings opens the next issue not yet answered
let replyAdvance = false;
let replyBusy = false;

const replyKey = (form: HTMLFormElement) => form.dataset.reply ?? '';
const replyForms = () => Array.from(document.querySelectorAll<HTMLFormElement>('form[data-reply]'));

// the form's pick and note, and whether they are not what was sent
function replyPending(form: HTMLFormElement): { letter: string; note: string } | null {
	const picked = form.querySelector<HTMLInputElement>('input[name="pick"]:checked');
	if (picked === null) return null;
	const area = form.querySelector<HTMLTextAreaElement>('textarea[name="note"]');
	const note = area?.value ?? '';
	const was = form.querySelector<HTMLInputElement>('input[name="pick"][data-was]');
	const same = was !== null && was.value === picked.value && (area?.dataset.was ?? '') === note;
	return same ? null : { letter: picked.value, note };
}

function replyTell(text: string, ok: boolean): void {
	replyTold = { text, ok };
	const said = document.querySelector<HTMLElement>('[data-said]');
	if (said === null) return;
	said.textContent = text;
	said.dataset.ok = String(ok);
}

// the button's count, and each pending line's words
function replyShow(): void {
	const pending = replyForms().filter((f) => replyPending(f) !== null);
	for (const form of replyForms()) {
		const row = form.closest<HTMLElement>('li[data-state]');
		const st = row?.querySelector<HTMLElement>('[data-st]');
		const pick = replyPending(form);
		if (row === null || row === undefined || st === null || st === undefined) continue;
		st.dataset.base ??= st.textContent ?? '';
		row.dataset.pending = String(pick !== null);
		st.textContent =
			pick === null
				? (st.dataset.base ?? '')
				: row.dataset.state === 'sent'
					? `Changed to ${pick.letter}, not sent`
					: `${pick.letter} picked, not sent`;
	}
	const button = document.querySelector<HTMLButtonElement>('button[data-send-all]');
	if (button === null) return;
	const n = pending.length;
	button.disabled = replyBusy || n === 0;
	button.textContent =
		n === 0 ? 'Send replies' : `Send ${String(n)} ${n === 1 ? 'reply' : 'replies'}`;
}

async function replySendAll(): Promise<void> {
	const pending = replyForms().flatMap((form) => {
		const pick = replyPending(form);
		return pick === null ? [] : [{ key: replyKey(form), pick }];
	});
	if (pending.length === 0) {
		replyTell('Pick a Choice on an issue first.', false);
		return;
	}
	replyBusy = true;
	replyShow();
	replyTell(pending.length === 1 ? 'Sending…' : `Sending ${String(pending.length)} replies…`, true);
	const sent: string[] = [];
	const failed: string[] = [];
	for (const { key, pick } of pending) {
		try {
			const res = await fetch(key, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(pick)
			});
			const body: unknown = await res.json().catch(() => null);
			const field = (name: string) => {
				if (typeof body !== 'object' || body === null) return '';
				const value: unknown = Object.entries(body).find(([k]) => k === name)?.[1];
				return typeof value === 'string' ? value : '';
			};
			if (res.ok) {
				replyDrafts.delete(key);
				sent.push(field('said'));
			} else
				failed.push(`${pick.letter}: ${field('why') || `the page answered ${String(res.status)}`}`);
		} catch {
			failed.push(`${pick.letter}: the page did not answer. Is \`nightjar ui\` still running?`);
		}
	}
	replyBusy = false;
	replyAdvance = sent.length > 0;
	const did = sent.length === 0 ? '' : `Sent ${sent.join('; ')}.`;
	replyTell(
		failed.length === 0 ? did : `${did}${did === '' ? '' : ' '}Could not send ${failed.join('; ')}`,
		failed.length === 0
	);
	replyShow();
}

// what the person picked and typed in `form`, kept until it is sent
function replyKeep(form: HTMLFormElement): void {
	const picked = form.querySelector<HTMLInputElement>('input[name="pick"]:checked');
	const note = form.querySelector<HTMLTextAreaElement>('textarea[name="note"]')?.value ?? '';
	replyDrafts.set(replyKey(form), { letter: picked?.value ?? null, note });
}

function replyRestore(): void {
	for (const form of replyForms()) {
		const key = replyKey(form);
		const draft = replyDrafts.get(key);
		if (draft !== undefined) {
			for (const radio of form.querySelectorAll<HTMLInputElement>('input[name="pick"]'))
				radio.checked = radio.value === draft.letter;
			const note = form.querySelector<HTMLTextAreaElement>('textarea[name="note"]');
			if (note) note.value = draft.note;
		}
		if (replyFocus?.form === key && !form.contains(document.activeElement))
			form.querySelector<HTMLElement>(replyFocus.field)?.focus();
	}
	if (replyAdvance) {
		replyAdvance = false;
		const next =
			document.querySelector<HTMLDetailsElement>('li[data-state="todo"] > details') ??
			document.querySelector<HTMLDetailsElement>('li[data-state="words"] > details');
		if (next) next.open = true;
	}
	if (replyTold !== null) replyTell(replyTold.text, replyTold.ok);
	replyShow();
}

document.addEventListener('submit', (e) => {
	const form = e.target instanceof HTMLFormElement ? e.target : null;
	if (form === null || form.dataset.reply === undefined) return;
	e.preventDefault();
	if (!replyBusy) void replySendAll();
});
document.addEventListener('click', (e) => {
	const button = e.target instanceof Element ? e.target.closest('button[data-send-all]') : null;
	if (button !== null && !replyBusy) void replySendAll();
});
for (const kind of ['input', 'change'])
	document.addEventListener(kind, (e) => {
		const form = e.target instanceof Element ? e.target.closest('form') : null;
		if (form instanceof HTMLFormElement && form.dataset.reply !== undefined) {
			replyKeep(form);
			replyShow();
		}
	});
document.addEventListener('focusin', (e) => {
	const t = e.target instanceof HTMLElement ? e.target : null;
	const form = t?.closest('form');
	replyFocus =
		t !== null && form instanceof HTMLFormElement && form.dataset.reply !== undefined
			? {
					form: replyKey(form),
					field:
						t instanceof HTMLTextAreaElement
							? 'textarea[name="note"]'
							: t instanceof HTMLInputElement
								? `input[name="pick"][value="${t.value}"]`
								: 'textarea[name="note"]'
				}
			: null;
});
{
	const panels = document.getElementById('panels');
	if (panels) panels.addEventListener('head-drawn', replyRestore);
	replyShow();
}
