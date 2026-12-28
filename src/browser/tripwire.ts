// The calls on a Tripwire of the Feature page, the drawer and the factory (`callHtml` in src/ui-logbook-map.ts, docs/adr/0066): a press of Keep this change or Undo it posts `{ file, call }` to the page's own server, which records it in the Feature's Logbook as the person's; the line beside the file then says what the call did, or why it was not made. The push that follows draws the step again with the call; what the last press on each file said is put back on each redraw (`head-drawn`, and `callShow` from the drawer's script), and on the factory it is put in the next drawing before that is swapped in.
interface CallTold {
	readonly text: string;
	readonly ok: boolean;
	readonly post: string;
	readonly file: string;
}
// what the last press on each file said, the latest press last
let callsTold: readonly CallTold[] = [];
let callBusy = false;

// The drawer's line and the factory's name the file they stand beside, and where its calls post, as the page holds more than one Feature's. The Feature page has one line for every file, which names neither and says what the last press did.
const callToldFor = ({ dataset }: HTMLElement): CallTold | undefined =>
	callsTold.findLast(
		({ post, file }) =>
			(!dataset.callSaid || dataset.callSaid === post) &&
			(dataset.file === undefined || dataset.file === file)
	);

// the buttons say they are off while a call is saved, and are not disabled, which would take the focus of the one pressed
function callShow(root: ParentNode = document): void {
	for (const b of root.querySelectorAll('button[data-tripwire-call]'))
		if (callBusy) b.setAttribute('aria-disabled', 'true');
		else b.removeAttribute('aria-disabled');
	for (const line of root.querySelectorAll<HTMLElement>('[data-call-said]')) {
		const told = callToldFor(line);
		if (told === undefined) continue;
		if (line.textContent !== told.text) line.textContent = told.text;
		line.dataset.ok = String(told.ok);
	}
}

function callTell(told: CallTold): void {
	callsTold = [...callsTold.filter((t) => t.post !== told.post || t.file !== told.file), told];
	callShow();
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
	const tell = (text: string, ok: boolean) => {
		callTell({ text, ok, post, file });
	};
	callBusy = true;
	tell('Saving…', true);
	try {
		const res = await fetch(post, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ file, call })
		});
		const body: unknown = await res.json().catch(() => null);
		tell(
			res.ok
				? `${file}: ${callField(body, 'said')}`
				: `Could not save the call on ${file}: ${callField(body, 'why') || `the page answered ${String(res.status)}`}`,
			res.ok
		);
	} catch {
		tell(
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
	if (panels) panels.addEventListener('head-drawn', () => callShow());
}
