// The Feature page's calls on a Tripwire (`callHtml` in src/ui-logbook-map.ts, docs/adr/0066): a press of Keep this change or Undo it posts `{ file, call }` to the page's own server, which records it in the Feature's Logbook as the person's; the step's line then says what the call did, or why it was not made. The push that follows draws the step again with the call; what the last press said is put back on each redraw (`head-drawn`).
let callTold: { text: string; ok: boolean } | null = null;
let callBusy = false;

function callTell(text: string, ok: boolean): void {
	callTold = { text, ok };
	for (const said of document.querySelectorAll<HTMLElement>('[data-call-said]')) {
		said.textContent = text;
		said.dataset.ok = String(ok);
	}
}

function callShow(): void {
	for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-tripwire-call]'))
		b.disabled = callBusy;
	if (callTold !== null) callTell(callTold.text, callTold.ok);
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
	callTell('Saving…', true);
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
			res.ok
		);
	} catch {
		callTell(
			`Could not save the call on ${file}: the page did not answer. Is \`nightjar ui\` still running?`,
			false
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
	if (panels) panels.addEventListener('head-drawn', callShow);
}
