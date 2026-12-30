// The Shortlist tab's half of Close (`closingHtml` in src/ui-shortlist.ts): the button opens the row's form, which shows the comment to post, and the form's own button is the second press. It posts the comment to the page's own server (SHORTLIST_CLOSE_PATH), and the push that follows draws the row again, closed or saying why not. The form is held through a live swap (`data-hold`, src/browser/morph.ts), so what the person typed stays.
// the row whose form is open, those whose press is on its way, and those a press closed, until the row is drawn closed
let closeOpen: string | null = null;
const closeBusy = new Set<string>();
const closeDone = new Set<string>();
// what each press said, by the row's key
const closeResults: Record<string, { ok: boolean; text: string } | undefined> = {};
const closeForms = (): HTMLFormElement[] =>
	Array.from(document.querySelectorAll<HTMLFormElement>('form[data-slform]'));
const closeForm = (key: string) => closeForms().find((f) => f.dataset.slform === key);
const closeAsk = (key: string) =>
	Array.from(document.querySelectorAll<HTMLElement>('button[data-slask]')).find(
		(b) => b.dataset.slask === key
	);
// focus on the row, where its button or form was taken from under it
function closeFocusRow(key: string): void {
	const at = document.activeElement;
	// a browser leaves focus on what was just hidden until it next draws
	if (at && at !== document.body && !at.closest('form[data-slform][hidden]')) return;
	Array.from(document.querySelectorAll<HTMLElement>('[data-slrow]'))
		.find((r) => r.dataset.slrow === key)
		?.focus();
}
function applyClose(): void {
	for (const form of closeForms()) {
		const key = form.dataset.slform ?? '';
		const open = closeOpen === key && !closeDone.has(key);
		const busy = closeBusy.has(key);
		form.hidden = !open;
		// a comment the person changed is held too once the ask is called off, for the next press
		const changed = Array.from(form.querySelectorAll('textarea')).some(
			(f) => f.value !== f.defaultValue
		);
		form.toggleAttribute('data-hold', open || changed);
		const ask = closeAsk(key);
		if (ask) {
			ask.hidden = open || closeDone.has(key);
			ask.setAttribute('aria-expanded', String(open));
		}
		for (const field of form.querySelectorAll('textarea')) field.readOnly = busy;
		for (const b of form.querySelectorAll('button')) {
			// it keeps focus while the press is on its way, as a disabled button would drop it
			b.setAttribute('aria-disabled', String(busy));
			const words = b.dataset.slsend;
			if (words !== undefined) b.textContent = busy ? CLOSE_WORDS.closing : words;
		}
	}
	for (const out of document.querySelectorAll<HTMLElement>('[data-slresult]')) {
		const key = out.dataset.slresult ?? '';
		const said = closeResults[key];
		// none said here: the server's own words, if it drew any, stay
		if (said === undefined) continue;
		// a row that merged or closed since keeps no word of a press that failed
		if (!said.ok && out.closest('[data-over]')) {
			closeResults[key] = undefined;
			continue;
		}
		out.hidden = false;
		out.textContent = said.text;
		out.dataset.ok = String(said.ok);
	}
	for (const key of [...closeDone]) if (!closeForm(key)) closeDone.delete(key);
	// the row was drawn again with no form, as its issue closed or changed
	if (closeOpen !== null && !closeForm(closeOpen)) {
		const key = closeOpen;
		closeOpen = null;
		closeFocusRow(key);
	}
}
// takes back what the row's last press said, and the field's mark with it
function closeUnsay(key: string): void {
	closeResults[key] = undefined;
	closeForm(key)?.querySelector('textarea')?.removeAttribute('aria-invalid');
	for (const out of document.querySelectorAll<HTMLElement>('[data-slresult]'))
		if (out.dataset.slresult === key) {
			out.hidden = true;
			// the field is described by it, hidden or not
			out.textContent = '';
		}
}
function closeStart(key: string): void {
	closeOpen = key;
	closeUnsay(key);
	applyClose();
	closeForm(key)?.querySelector('textarea')?.focus();
}
// calls off the open ask, unless its press is on its way; what was typed stays for the next press
function closeLeave(): void {
	const key = closeOpen;
	if (key === null || closeBusy.has(key)) return;
	closeOpen = null;
	applyClose();
	closeAsk(key)?.focus();
}
async function closeSend(form: HTMLFormElement): Promise<void> {
	const { slform: key, shortlistName: name, issue } = form.dataset;
	const field = form.querySelector('textarea');
	if (key === undefined || name === undefined || issue === undefined || !field) return;
	if (closeOpen !== key || closeBusy.has(key)) return;
	const comment = field.value;
	if (comment.trim() === '') {
		const text = CLOSE_WORDS.failed + ': ' + CLOSE_WORDS.empty;
		closeResults[key] = { ok: false, text };
		field.setAttribute('aria-invalid', 'true');
		fleetSay(text);
		applyClose();
		field.focus();
		return;
	}
	closeBusy.add(key);
	closeResults[key] = undefined;
	applyClose();
	let failed: string | null = null;
	// no answer, or a fault with no reason given, may have come after a write
	let lost = false;
	try {
		const res = await fetch(
			SHORTLIST_CLOSE_PATH +
				'?shortlist=' +
				encodeURIComponent(name) +
				'&issue=' +
				encodeURIComponent(issue),
			{
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ comment })
			}
		);
		if (!res.ok) {
			const why = await fleetWhy(res);
			lost = why === '' && res.status >= 500;
			failed = why || unansweredWhy(res.status);
		}
	} catch {
		lost = true;
	}
	closeBusy.delete(key);
	const closed = !lost && failed === null;
	if (closed) closeDone.add(key);
	const said = closed
		? { ok: true, text: CLOSE_WORDS.closed }
		: { ok: false, text: lost ? CLOSE_WORDS.lost : CLOSE_WORDS.failed + ': ' + String(failed) };
	closeResults[key] = said;
	fleetSay(said.text);
	applyClose();
	if (closed) {
		if (closeOpen === key) closeOpen = null;
		closeFocusRow(key);
	}
}
// a click in the panels: on Close it opens the row's form, on Leave it open it closes it; true when it was either
function closeClick(t: Element | null): boolean {
	const ask = t && t.closest<HTMLElement>('button[data-slask]');
	if (ask && ask.dataset.slask !== undefined) {
		// one ask at a time, and none beside a press on its way
		if (closeOpen === null || !closeBusy.has(closeOpen)) closeStart(ask.dataset.slask);
		return true;
	}
	if (t && t.closest('button[data-slleave]')) {
		closeLeave();
		return true;
	}
	return false;
}
if (typeof document.addEventListener === 'function') {
	document.addEventListener('keydown', (e) => {
		// an Escape that ends an input method's composition is not one that calls off the ask
		if (e.key === 'Escape' && !e.isComposing) closeLeave();
	});
	// a comment refused as empty is no longer marked once it is typed in
	document.addEventListener('input', (e) => {
		const field = e.target;
		if (!(field instanceof HTMLTextAreaElement) || !field.hasAttribute('aria-invalid')) return;
		const key = field.closest('form')?.dataset.slform;
		if (key !== undefined) closeUnsay(key);
	});
	document.addEventListener('submit', (e) => {
		const form = e.target;
		if (!(form instanceof HTMLFormElement) || form.dataset.slform === undefined) return;
		e.preventDefault();
		void closeSend(form);
	});
}
