// The replies to the person's Open issues on the Feature page and the factory (`yoursHtml` and `answerForm` in src/ui-logbook-map.ts, docs/adr/0054): the person picks a Choice on as many issues as they like, a note on each if they want, and the checklist's one Send button posts every pick not yet sent, each to the page's own server, which posts it as their reply on the pull request; it then says what it sent, or why one was not, and opens the next issue not yet answered. A pick is pending while it is not the one sent (`data-was`) or its note changed: its line in the checklist says so, and the button counts them. A push draws the checklist again: what the person picked and typed but has not sent, what the last send said, and the field they were in are put back, so a redraw never takes a half-made reply away. The Feature page does so on `head-drawn`, when its To settle tab is drawn; the factory puts it all in the next drawing before it swaps that in (`replyHold`), and moves from one Feature to another, so what a send says is kept for each Feature.
// each form's unsent pick and note, by where it posts (`data-reply`)
const replyDrafts = new Map<string, { letter: string | null; note: string }>();
// what the last send of each Feature said, by where its replies post, until it sends again
const replyTold = new Map<string, { text: string; ok: boolean }>();
// the form and field the person was in when the push came
let replyFocus: { form: string; field: string } | null = null;
// the Features with a send under way
const replyBusy = new Set<string>();
// the picks on their way to the page, by where they post: their lines say so until each lands
const replySending = new Set<string>();

const replyKey = (form: HTMLFormElement) => form.dataset.reply ?? '';
const replyForms = (root: ParentNode = document) =>
	Array.from(root.querySelectorAll<HTMLFormElement>('form[data-reply]'));
// where the replies of the Feature on the page post: a page shows the checklist of one alone
const replyPlace = (root: ParentNode = document) => {
	const [form] = replyForms(root);
	return form === undefined ? '' : (replyKey(form).split('?')[0] ?? '');
};
const replyButton = (root: ParentNode = document) =>
	root.querySelector<HTMLButtonElement>('button[data-send-all]');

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

// what the last send of the Feature on the page said, beside its button
function replySay(root: ParentNode = document): void {
	const told = replyTold.get(replyPlace(root));
	const said = root.querySelector<HTMLElement>('[data-said]');
	if (told === undefined || said === null) return;
	if (said.textContent !== told.text) said.textContent = told.text;
	said.dataset.ok = String(told.ok);
}

function replyTell(place: string, text: string, ok: boolean): void {
	replyTold.set(place, { text, ok });
	replySay();
}

// the button's count, and each pending line's words
function replyShow(root: ParentNode = document): void {
	const pending = replyForms(root).filter((f) => replyPending(f) !== null);
	for (const form of replyForms(root)) {
		const row = form.closest<HTMLElement>('li[data-state]');
		const st = row?.querySelector<HTMLElement>('[data-st]');
		const pick = replyPending(form);
		if (row === null || row === undefined || st === null || st === undefined) continue;
		st.dataset.base ??= st.textContent ?? '';
		const sending = replySending.has(replyKey(form));
		row.dataset.pending = String(pick !== null);
		row.dataset.sending = String(sending);
		row.setAttribute('aria-busy', String(sending));
		for (const field of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
			'input, textarea'
		))
			field.disabled = sending;
		st.textContent = sending
			? `Sending ${pick?.letter ?? ''}…`
			: pick === null
				? (st.dataset.base ?? '')
				: row.dataset.state === 'sent'
					? `Changed to ${pick.letter}, not sent`
					: `${pick.letter} picked, not sent`;
	}
	const button = replyButton(root);
	if (button === null) return;
	const n = pending.length;
	const busy = replyBusy.has(replyPlace(root));
	// why the button is off, while a question still waits for its pick; not beside what the last send said, which a complaint would contradict
	const hint = root.querySelector<HTMLElement>('[data-pick-first]');
	if (hint !== null)
		hint.hidden =
			busy ||
			n > 0 ||
			replyTold.has(replyPlace(root)) ||
			root.querySelector('li[data-state="todo"] form') === null;
	const off = busy || n === 0;
	// a button disabled under the person's focus would lose it, so while they are on it it only says it is off
	const live = replyButton();
	button.disabled = off && (live === null || live !== document.activeElement);
	button.setAttribute('aria-disabled', String(off));
	button.textContent = busy
		? 'Sending…'
		: n === 0
			? replyForms(root).length === 1
				? 'Send reply'
				: 'Send replies'
			: `Send ${String(n)} ${n === 1 ? 'reply' : 'replies'}`;
}

// how many replies go out at once: enough that three or four picks land together, few enough that a long list does not start a crowd of `gh` calls
const REPLY_AT_ONCE = 4;

// post one pick; what the page said it posted, or why it did not
async function replyPost(
	key: string,
	pick: { letter: string; note: string }
): Promise<{ said: string } | { why: string }> {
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
		return res.ok
			? { said: field('said') }
			: { why: field('why') || `the page answered ${String(res.status)}` };
	} catch {
		return { why: 'the page did not answer. Is `nightjar ui` still running?' };
	}
}

// the line under the list while replies go out: how many there are, and how many have landed
function replyProgress(place: string, total: number, landed: number): void {
	replyTell(
		place,
		total === 1
			? 'Sending your reply to the pull request…'
			: `Sending ${String(total)} replies to the pull request… ${String(landed)} of ${String(total)} sent`,
		true
	);
}

// a reply landed: its line reads as sent at once, before the push draws the page again
function replyLanded(key: string, pick: { letter: string; note: string }, said: string): void {
	const form = replyForms().find((f) => replyKey(f) === key);
	if (form === undefined) return;
	for (const radio of form.querySelectorAll<HTMLInputElement>('input[name="pick"]')) {
		if (radio.value === pick.letter) radio.dataset.was = '';
		else delete radio.dataset.was;
	}
	const area = form.querySelector<HTMLTextAreaElement>('textarea[name="note"]');
	if (area) area.dataset.was = pick.note;
	const row = form.closest<HTMLElement>('li[data-state]');
	const st = row?.querySelector<HTMLElement>('[data-st]');
	if (row) row.dataset.state = 'sent';
	if (st) st.dataset.base = `Sent: ${said || pick.letter}`;
}

// The issue to answer next, opened after a send: the first to pick, else the first to answer in words. The one the person was in closes, so focus left in it goes to the one that opened.
function replyNext(): void {
	const next =
		document.querySelector<HTMLDetailsElement>('li[data-state="todo"] > details') ??
		document.querySelector<HTMLDetailsElement>('li[data-state="words"] > details');
	if (next === null || next.open) return;
	const others = Array.from(next.closest('ol')?.querySelectorAll('details') ?? []);
	const inside = others.some((d) => d !== next && d.open && d.contains(document.activeElement));
	for (const d of others) d.open = d === next;
	if (inside) next.querySelector('summary')?.focus({ preventScroll: true });
}

// Back to the field the person was in, where a drawing or a send took the focus from it; whether it went there
function replyRefocus(): boolean {
	const on = document.activeElement;
	if (replyFocus === null || (on !== null && on !== document.body && on.isConnected)) return false;
	const { form: key, field } = replyFocus;
	const form = replyForms().find((f) => replyKey(f) === key);
	const back = form?.querySelector<HTMLElement>(field);
	back?.focus({ preventScroll: true });
	return back !== null && back !== undefined;
}

async function replySendAll(): Promise<void> {
	const place = replyPlace();
	const pending = replyForms().flatMap((form) => {
		const pick = replyPending(form);
		const no = form.closest('li[data-state]')?.querySelector('.lb-ix > span')?.textContent ?? '';
		return pick === null ? [] : [{ key: replyKey(form), pick, no }];
	});
	if (pending.length === 0) {
		replyTell(place, 'Pick a Choice on an issue first.', false);
		return;
	}
	const several = replyForms().length > 1;
	replyBusy.add(place);
	for (const { key } of pending) replySending.add(key);
	replyShow();
	const sent: string[] = [];
	const failed: string[] = [];
	replyProgress(place, pending.length, 0);
	// a few at once, each line told as it lands, rather than one after another behind one word
	const queue = [...pending];
	let left = pending.length;
	const worker = async () => {
		for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
			const { key, pick, no } = next;
			const answer = await replyPost(key, pick);
			replySending.delete(key);
			left--;
			if ('said' in answer) {
				replyDrafts.delete(key);
				replyLanded(key, pick, answer.said);
				sent.push(answer.said || pick.letter);
			} else
				failed.push(
					`${pick.letter}${several && no !== '' ? ` on issue ${no}` : ''}: ${answer.why}`
				);
			replyShow();
			if (left > 0) replyProgress(place, pending.length, sent.length);
		}
	};
	await Promise.all(Array.from({ length: Math.min(REPLY_AT_ONCE, pending.length) }, worker));
	replyBusy.delete(place);
	const did = sent.length === 0 ? '' : `Sent ${sent.join('; ')}.`;
	replyTell(
		place,
		failed.length === 0 ? did : `${did}${did === '' ? '' : ' '}Could not send ${failed.join('; ')}`,
		failed.length === 0
	);
	replyShow();
	// the person may have gone on to another Feature meanwhile
	if (place !== replyPlace()) return;
	replyRefocus();
	if (sent.length > 0) replyNext();
}

// what the person picked and typed in `form`, kept until it is sent
function replyKeep(form: HTMLFormElement): void {
	const picked = form.querySelector<HTMLInputElement>('input[name="pick"]:checked');
	const note = form.querySelector<HTMLTextAreaElement>('textarea[name="note"]')?.value ?? '';
	replyDrafts.set(replyKey(form), { letter: picked?.value ?? null, note });
}

// Puts into `next`, a drawing not yet on the page, the picks and the words the person has not sent and what the last send said, as attributes and text: the swap then finds the fields as they are, and leaves the caret where it was.
function replyHold(next: ParentNode): void {
	for (const form of replyForms(next)) {
		const draft = replyDrafts.get(replyKey(form));
		if (draft === undefined) continue;
		const radios = Array.from(form.querySelectorAll<HTMLInputElement>('input[name="pick"]'));
		for (const radio of radios) radio.removeAttribute('checked');
		radios.find((r) => r.value === draft.letter)?.setAttribute('checked', '');
		const note = form.querySelector<HTMLTextAreaElement>('textarea[name="note"]');
		if (note) note.textContent = draft.note;
	}
	replyShow(next);
	replySay(next);
}

function replyRestore(): void {
	for (const form of replyForms()) {
		const key = replyKey(form);
		const draft = replyDrafts.get(key);
		if (draft !== undefined) {
			for (const radio of form.querySelectorAll<HTMLInputElement>('input[name="pick"]'))
				radio.checked = radio.value === draft.letter;
			const note = form.querySelector<HTMLTextAreaElement>('textarea[name="note"]');
			if (note && note.value !== draft.note) note.value = draft.note;
		}
		if (replyFocus?.form === key && !form.contains(document.activeElement))
			form.querySelector<HTMLElement>(replyFocus.field)?.focus();
	}
	replySay();
	replyShow();
}

const replyIdle = () => !replyBusy.has(replyPlace());
document.addEventListener('submit', (e) => {
	const form = e.target instanceof HTMLFormElement ? e.target : null;
	if (form === null || form.dataset.reply === undefined) return;
	e.preventDefault();
	if (replyIdle()) void replySendAll();
});
document.addEventListener('click', (e) => {
	const button = e.target instanceof Element ? e.target.closest('button[data-send-all]') : null;
	if (button !== null && button.getAttribute('aria-disabled') !== 'true' && replyIdle())
		void replySendAll();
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
