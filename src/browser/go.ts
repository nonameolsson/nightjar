// Give the Go in place, on Today, the Board, the Table and in the drawer over them (`giveTheGo` in src/ui.ts; docs/adr/0021): the first press asks, the second posts it to the page's own server, as on the Fleet, and the result shows beside the button. The Fleet's script comes first and holds the post, the words and the live region (`fleetPost`, `fleetSay`). A Feature is drawn on several views and in the drawer at once, so a press is kept by its Feature and shown on every button of it.
// the button pressed once and waiting for its second press: `one <id>`, or `all <Cause>` for the Features one Cause holds; the ask stays until the second press, Escape, a click elsewhere or focus leaving it, never on a clock
let goArmed: string | null = null;
type GoSaid = { ok: boolean; text: string; working: boolean };
// what each press said, by the same key, kept across a live swap and forgotten once the page draws no button for it
const goSaid = new Map<string, GoSaid>();
// where focus goes when a press's row leaves the view: the Feature after it
let goNext: { left: string; feature: string | undefined } | null = null;

const GO_BUTTONS = 'button[data-cgo], button[data-cgoall]';
const goKey = (b: HTMLElement) =>
	b.dataset.cgo !== undefined ? 'one ' + b.dataset.cgo : 'all ' + (b.dataset.cgoall ?? '');
const goTargets = (b: HTMLElement) => (b.dataset.ctargets ?? '').split(' ').filter(Boolean);
// what a button says now: at rest, asking, on its way, or done
function goWords(b: HTMLElement, armed: boolean, said: GoSaid | undefined): string {
	if (said?.working === true) return said.text;
	if (said?.ok === true) return FLEET_DONE.giveGo ?? '';
	if (b.dataset.cgo !== undefined) return (armed ? FLEET_ASK.giveGo : FLEET_BUTTON.giveGo) ?? '';
	const n = goTargets(b).length;
	return armed ? 'Give the Go to ' + String(n) + ' Features?' : (b.dataset.cwords ?? '');
}
// draws every button and result as the presses stand, after a press and after each live swap
function applyGo(): void {
	const drawn = new Set<string>();
	for (const b of document.querySelectorAll<HTMLElement>(GO_BUTTONS)) {
		const key = goKey(b);
		drawn.add(key);
		const armed = goArmed === key;
		const said = goSaid.get(key);
		const words = goWords(b, armed, said);
		if (b.textContent !== words) b.textContent = words;
		attr(b, 'data-armed', String(armed));
		// it keeps focus while the press is on its way, as a disabled button would drop it
		attr(b, 'aria-disabled', String(said?.working === true || said?.ok === true));
		const to = b.dataset.cgo !== undefined ? ' to ' + (b.dataset.cnamed ?? '') : '';
		attr(
			b,
			'aria-label',
			words.replace(/\?$/, '') + to + (armed ? '? ' + (FLEET_AGAIN.giveGo ?? '') : '')
		);
	}
	for (const out of document.querySelectorAll<HTMLElement>('[data-cgosaid]')) {
		const said = goSaid.get(
			out.dataset.call === undefined
				? 'one ' + (out.dataset.cgosaid ?? '')
				: 'all ' + out.dataset.call
		);
		// the button says a press that went through; only a fault needs words of its own
		const fault = said !== undefined && !said.ok ? said.text : '';
		out.hidden = fault === '';
		if (out.textContent !== fault) out.textContent = fault;
		out.dataset.ok = String(fault === '');
	}
	for (const key of [...goSaid.keys()])
		if (!drawn.has(key) && goSaid.get(key)?.working !== true) goSaid.delete(key);
	if (goArmed !== null && !drawn.has(goArmed)) goArmed = null;
	moveGoFocus(drawn);
}
// a press that went through takes its row away with the next live event: focus then goes to the title of the row after it, never to the top of the page
function moveGoFocus(drawn: ReadonlySet<string>): void {
	if (goNext === null || drawn.has(goNext.left)) return;
	const { feature } = goNext;
	goNext = null;
	const at = document.activeElement;
	if (at && at !== document.body) return;
	const next = Array.from(document.querySelectorAll<HTMLElement>('button[data-feature]')).find(
		(b) => b.dataset.feature === feature && b.offsetParent !== null
	);
	(next ?? panels).focus({ preventScroll: next === undefined });
}
function disarmGo(): void {
	if (goArmed === null) return;
	goArmed = null;
	applyGo();
}
// the Feature after the one whose row holds `b`, else the one before it, among those the view shows
function goAfter(b: HTMLElement): string | undefined {
	const row = b.closest<HTMLElement>(ROWS);
	const rows = shownFeatures();
	const at = row ? rows.indexOf(row) : -1;
	return at === -1 ? undefined : (rows[at + 1] ?? rows[at - 1])?.dataset.id;
}
async function giveGo(b: HTMLElement): Promise<void> {
	const key = goKey(b);
	const one = b.dataset.cgo;
	const targets = one === undefined ? goTargets(b) : [one];
	const names =
		one === undefined ? (b.dataset.cnamed ?? '').split('; ') : [b.dataset.cnamed ?? one];
	goNext = { left: key, feature: goAfter(b) };
	const given: string[] = [];
	const failed: string[] = [];
	for (const [i, target] of targets.entries()) {
		const text =
			one === undefined
				? 'Giving the Go, ' + String(i + 1) + ' of ' + String(targets.length)
				: 'Giving the Go';
		goSaid.set(key, { ok: true, text, working: true });
		applyGo();
		const r = await fleetPost('giveGo', target);
		const name = names[i] ?? target;
		if (r.ok) given.push(name);
		else failed.push(one === undefined ? name + ': ' + r.text : r.text);
	}
	const fault = failed.join('. ');
	goSaid.set(key, { ok: failed.length === 0, text: fault, working: false });
	applyGo();
	fleetSay(
		[given.length > 0 ? String(FLEET_DONE.giveGo) + ' to ' + given.join(' and ') : '', fault]
			.filter(Boolean)
			.join('. ')
	);
}
// a click anywhere: on Give the Go it asks or gives it, and anywhere else it calls off a press waiting for its second
function goClick(t: Element | null): void {
	const b = t ? t.closest<HTMLElement>(GO_BUTTONS) : null;
	const key = b ? goKey(b) : null;
	const confirmed = goArmed !== null && goArmed === key;
	disarmGo();
	if (!b || key === null) return;
	const said = goSaid.get(key);
	if (said !== undefined && (said.working || said.ok)) return;
	if (confirmed) {
		void giveGo(b);
		return;
	}
	goSaid.delete(key);
	goArmed = key;
	applyGo();
}
if (typeof document.addEventListener === 'function') {
	document.addEventListener('click', (e) => goClick(e.target instanceof Element ? e.target : null));
	// heard on the way down, so Escape calls off the ask and leaves the drawer open
	document.addEventListener(
		'keydown',
		(e) => {
			if (e.key !== 'Escape' || goArmed === null) return;
			e.preventDefault();
			e.stopPropagation();
			disarmGo();
		},
		true
	);
	document.addEventListener('focusout', (e) => {
		const from = e.target instanceof HTMLElement ? e.target.closest(GO_BUTTONS) : null;
		if (from && e.relatedTarget instanceof Element) disarmGo();
	});
}
