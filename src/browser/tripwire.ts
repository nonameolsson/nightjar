// The calls on a Tripwire of the Feature page and the drawer (`callHtml` in src/ui-logbook-map.ts, docs/adr/0066): a press of Keep this change or Undo it posts `{ file, call }` to the page's own server, which records it in the Feature's Logbook as the person's; the step's line then says what the call did, or why it was not made. The push that follows draws the step again with the call; what the last press said is put back on each redraw (`head-drawn`, and `callShow` from the drawer's script), and on the factory it is put in the next drawing before that is swapped in.
let callTold: { text: string; ok: boolean; post: string } | null = null;
let callBusy = false;

// said beside the call's own Feature: the drawer's line names where its calls post, as the page holds more than one Feature's; the Feature page's names none
function callTell(text: string, ok: boolean, post: string, root: ParentNode = document): void {
	callTold = { text, ok, post };
	for (const said of root.querySelectorAll<HTMLElement>('[data-call-said]')) {
		if (said.dataset.callSaid && said.dataset.callSaid !== post) continue;
		if (said.textContent !== text) said.textContent = text;
		said.dataset.ok = String(ok);
	}
}

// the buttons say they are off while a call is saved, and are not disabled, which would take the focus of the one pressed
function callShow(root: ParentNode = document): void {
	for (const b of root.querySelectorAll('button[data-tripwire-call]'))
		if (callBusy) b.setAttribute('aria-disabled', 'true');
		else b.removeAttribute('aria-disabled');
	if (callTold !== null) callTell(callTold.text, callTold.ok, callTold.post, root);
}

// a field of the server's JSON answer, or nothing
function callField(body: unknown, name: string): string {
	if (typeof body !== 'object' || body === null) return '';
	const value: unknown = Object.entries(body).find(([k]) => k === name)?.[1];
	return typeof value === 'string' ? value : '';
}

async function callPost(button: HTMLButtonElement): Promise<void> {
	const { tripwireCall: call, file, post } = button.dataset;
	if (call === undefined || file === undefined || post === undefined) return;
	callBusy = true;
	callShow();
	callTell('Saving…', true, post);
	try {
		const res = await fetch(post, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ file, call })
		});
		const body: unknown = await res.json().catch(() => null);
		callTell(
			res.ok
				? `${file}: ${callField(body, 'said')}`
				: `Could not save the call on ${file}: ${callField(body, 'why') || `the page answered ${String(res.status)}`}`,
			res.ok,
			post
		);
	} catch {
		callTell(
			`Could not save the call on ${file}: the page did not answer. Is \`nightjar ui\` still running?`,
			false,
			post
		);
	}
	callBusy = false;
	callShow();
}

document.addEventListener('click', (e) => {
	const button =
		e.target instanceof Element
			? e.target.closest<HTMLButtonElement>('button[data-tripwire-call]')
			: null;
	if (button !== null && !callBusy) void callPost(button);
});
{
	const panels = document.getElementById('panels');
	if (panels) panels.addEventListener('head-drawn', () => callShow());
}
