// The Feature page's reply to an Open issue (`answerForm` in src/ui-logbook-map.ts, docs/adr/0053): Send reply posts the picked Choice and the note to the page's own server, which posts them as the person's reply on the pull request, and the form then says what it posted, or why it did not. A press with no Choice picked posts nothing. The page's server keeps what it posted, so the form it draws afterwards says Sent; sending again posts a new reply, whose pick the Code host reads instead. A push draws the banner again (`head-drawn`): what the person picked and typed but has not sent yet, what the last press said, and the field they were typing in are put back, so a redraw never takes a half-made reply away.
// each form's unsent pick and note, by where it posts (`data-reply`)
const replyDrafts = new Map<string, { letter: string | null; note: string }>();
// what each form's last press said, until a redraw draws what the server knows
const replyTold = new Map<string, { text: string; ok: boolean }>();
// the form and field the person was in when the push came
let replyFocus: { form: string; field: string } | null = null;

const replyKey = (form: HTMLFormElement) => form.dataset.reply ?? '';

function replyTell(form: HTMLFormElement, text: string, ok: boolean): void {
	const said = form.querySelector<HTMLElement>('[data-said]');
	if (said === null) return;
	said.textContent = text;
	said.dataset.ok = String(ok);
}

async function replySend(form: HTMLFormElement): Promise<void> {
	const key = replyKey(form);
	const tell = (text: string, ok: boolean) => {
		replyTold.set(key, { text, ok });
		for (const f of document.querySelectorAll<HTMLFormElement>('form[data-reply]'))
			if (replyKey(f) === key) replyTell(f, text, ok);
	};
	const picked = form.querySelector<HTMLInputElement>('input[name="pick"]:checked');
	if (picked === null) {
		tell('Pick one of its Choices first.', false);
		return;
	}
	const note = form.querySelector<HTMLTextAreaElement>('textarea[name="note"]')?.value ?? '';
	const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
	if (button) button.disabled = true;
	tell('Sending…', true);
	try {
		const res = await fetch(key, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ letter: picked.value, note })
		});
		const body: unknown = await res.json().catch(() => null);
		const field = (name: string) => {
			if (typeof body !== 'object' || body === null) return '';
			const value: unknown = Object.entries(body).find(([k]) => k === name)?.[1];
			return typeof value === 'string' ? value : '';
		};
		if (res.ok) {
			// sent: the draft is the reply now, and the server draws it as sent from here on
			replyDrafts.delete(key);
			for (const f of document.querySelectorAll<HTMLFormElement>('form[data-reply]'))
				if (replyKey(f) === key) {
					f.dataset.sent = 'true';
					const again = f.querySelector<HTMLButtonElement>('button[type="submit"]');
					if (again) again.textContent = 'Send again';
				}
			tell(`Sent: ${field('said')}. Send again to change it.`, true);
		} else
			tell(
				`Could not send it: ${field('why') || `the page answered ${String(res.status)}`}`,
				false
			);
	} catch {
		tell('Could not send it: the page did not answer. Is `nightjar ui` still running?', false);
	}
	// the redraw the reply brings may have put a new form in this one's place
	for (const f of document.querySelectorAll<HTMLFormElement>('form[data-reply]'))
		if (replyKey(f) === key) {
			const b = f.querySelector<HTMLButtonElement>('button[type="submit"]');
			if (b) b.disabled = false;
		}
}

// what the person picked and typed in `form`, kept until it is sent
function replyKeep(form: HTMLFormElement): void {
	const picked = form.querySelector<HTMLInputElement>('input[name="pick"]:checked');
	const note = form.querySelector<HTMLTextAreaElement>('textarea[name="note"]')?.value ?? '';
	replyDrafts.set(replyKey(form), { letter: picked?.value ?? null, note });
}

function replyRestore(): void {
	for (const form of document.querySelectorAll<HTMLFormElement>('form[data-reply]')) {
		const key = replyKey(form);
		const draft = replyDrafts.get(key);
		if (draft !== undefined) {
			for (const radio of form.querySelectorAll<HTMLInputElement>('input[name="pick"]'))
				radio.checked = radio.value === draft.letter;
			const note = form.querySelector<HTMLTextAreaElement>('textarea[name="note"]');
			if (note) note.value = draft.note;
		}
		// what the last press said stands until the server draws a word of its own (Sent)
		const said = form.querySelector<HTMLElement>('[data-said]');
		const told = replyTold.get(key);
		if (told !== undefined && said !== null && (said.textContent ?? '').trim() === '')
			replyTell(form, told.text, told.ok);
		if (replyFocus?.form === key && !form.contains(document.activeElement))
			form.querySelector<HTMLElement>(replyFocus.field)?.focus();
	}
}

document.addEventListener('submit', (e) => {
	const form = e.target instanceof HTMLFormElement ? e.target : null;
	if (form === null || form.dataset.reply === undefined) return;
	e.preventDefault();
	void replySend(form);
});
for (const kind of ['input', 'change'])
	document.addEventListener(kind, (e) => {
		const form = e.target instanceof Element ? e.target.closest('form') : null;
		if (form instanceof HTMLFormElement && form.dataset.reply !== undefined) replyKeep(form);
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
								: 'button[type="submit"]'
				}
			: null;
});
{
	const panels = document.getElementById('panels');
	if (panels) panels.addEventListener('head-drawn', replyRestore);
}
