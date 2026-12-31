// Give the Go in place, on Today, the Board, the Table and in the drawer over them (`giveTheGo` in src/ui.ts; docs/adr/0021): the first press asks, the second posts it to the page's own server, as on the Fleet, and the result shows beside the button. The Fleet's scripts come first and hold the post, the words and the live region (`fleetPost` in src/browser/fleet-post.ts, `fleetSay` in src/browser/fleet.ts). A Feature is drawn on several views and in the drawer at once, so a press is kept by its Feature and shown on every button of it.
// the button pressed once and waiting for its second press: `one <id>`, or `all <Cause>` for the Features one Cause holds; the ask stays until the second press, Escape, a click elsewhere or focus leaving it, never on a clock
let goArmed: string | null = null;
// when that press was made, by its event's clock
let goArmedAt = 0;
// how soon after the first press a click by pointer is the same double-click, and gives nothing
const GO_SETTLE_MS = 500;
type GoSaid = { ok: boolean; text: string; working: boolean };
// what each press said, by the same key, kept across a live swap and forgotten once the page draws no button for it
const goSaid = new Map<string, GoSaid>();
// where focus goes when a press's row leaves the view: the Feature after it
let goNext: { left: string; feature: string | undefined } | null = null;

// where a Feature's row stood on Today: how tall it was, and the Features of its family's rows and lines, in the order they stood
type GoPlace = { height: number; family: readonly string[] };
// the Features just given the Go from Today's rows, each with the line that stands in its row's place for a moment, so the row does not vanish under the pointer without a word
const goGiven = new Map<string, GoPlace & { named: string; line?: HTMLElement; fault?: string }>();
// at least this long, and then until the pointer and focus have left Your move, so no row moves under either
const GO_GIVEN_MS = 6000;
const GO_LEFT_MS = 1000;

const GO_BUTTONS = 'button[data-cgo], button[data-cgoall]';
const goKey = (b: HTMLElement) =>
	b.dataset.cgo !== undefined ? 'one ' + b.dataset.cgo : 'all ' + (b.dataset.cgoall ?? '');
const goTargets = (b: HTMLElement) => (b.dataset.ctargets ?? '').split(' ').filter(Boolean);
// what a button says now: at rest, asking, on its way, or done
function goWords(b: HTMLElement, armed: boolean, said: GoSaid | undefined): string {
	if (said?.working === true) return said.text;
	if (said?.ok === true) return FLEET_DONE.giveGo ?? '';
	if (b.dataset.cgo !== undefined)
		return (armed ? (b.dataset.cask ?? FLEET_ASK.giveGo) : FLEET_BUTTON.giveGo) ?? '';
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
	applyRows();
	drawGiven();
	moveGoFocus(drawn);
}
// where the Today row of a Feature stands now; nothing where it has none
function goPlace(target: string): GoPlace | undefined {
	const row = todayRow(target);
	if (!row) return undefined;
	const family = Array.from(row.parentElement?.children ?? []).flatMap((at) => {
		const id = at instanceof HTMLElement ? (at.dataset.id ?? at.dataset.cgiven) : undefined;
		return id === undefined ? [] : [id];
	});
	return { height: row.offsetHeight, family };
}
// remembers the place of a Feature given the Go, for the line that takes it
function keepGiven(target: string, named: string, place: GoPlace): void {
	goGiven.set(target, { named, ...place });
	const leave = () => {
		if (inYours()) {
			setTimeout(leave, GO_LEFT_MS);
			return;
		}
		goGiven.delete(target);
		drawGiven();
	};
	setTimeout(leave, GO_GIVEN_MS);
}
// whether the pointer or focus is in Your move
function inYours(): boolean {
	const band = document.querySelector('.band[data-band="yours"]');
	return band !== null && (band.matches(':hover') || band.contains(document.activeElement));
}
const todayRow = (id: string) =>
	Array.from(document.querySelectorAll<HTMLElement>('.yrow[data-id]')).find(
		(r) => r.dataset.id === id
	);
// "Go given to #521, API tokens. 3rd in line. Take it back" in the place of each row that left, as tall as the row was, in its family in the order the rows had; at the head of Your move where its family left with it. A line keeps its element from one drawing to the next, so its button keeps focus.
function drawGiven(): void {
	const focused = document.activeElement;
	const lines = new Set<Element>();
	// what stands for a Feature of a family: its row, or the line this drawing has already put in its place
	const standing = (id: string) => {
		const line = goGiven.get(id)?.line;
		return todayRow(id) ?? (line && lines.has(line) ? line : undefined);
	};
	for (const [id, given] of goGiven) {
		const { named, height, family } = given;
		if (todayRow(id)) continue;
		const line = given.line ?? document.createElement('p');
		given.line = line;
		lines.add(line);
		line.className = 'go-given';
		line.dataset.cgiven = id;
		line.style.minHeight = String(height) + 'px';
		// its place, as the Board's Queue says it
		const place = Array.from(document.querySelectorAll<HTMLElement>('[data-id]'))
			.filter((c) => c.dataset.id === id)
			.map((c) => /\d+(?:st|nd|rd|th) in line/.exec(c.textContent)?.[0])
			.find((p) => p !== undefined);
		const said =
			String(FLEET_DONE.giveGo) +
			' to ' +
			named +
			'.' +
			(place === undefined ? '' : ' ' + place + '.') +
			(given.fault === undefined ? '' : ' ' + given.fault);
		if (line.firstElementChild === null) {
			const back = document.createElement('button');
			back.type = 'button';
			back.className = 'act';
			back.dataset.ctake = id;
			back.dataset.cnamed = named;
			back.textContent = TAKE_BACK.button;
			attr(back, 'aria-label', 'Take the Go back from ' + named);
			line.append(document.createElement('span'), back);
		}
		const [words, back] = Array.from(line.children);
		if (words && words.textContent !== said) words.textContent = said;
		// only while it still waits in the Queue
		if (back instanceof HTMLElement) back.hidden = place === undefined || given.fault !== undefined;
		// before the nearest one after it that still stands, else after the nearest one before it
		const at = family.indexOf(id);
		const next = family
			.slice(at + 1)
			.map(standing)
			.find(Boolean);
		const last = family.slice(0, at).map(standing).findLast(Boolean);
		if (next) next.before(line);
		else if (last) last.after(line);
		else document.querySelector('.band[data-band="yours"] .tab')?.after(line);
	}
	for (const old of document.querySelectorAll('.go-given')) if (!lines.has(old)) old.remove();
	// a line put back in its place lost the focus its button had
	if (focused instanceof HTMLElement && focused !== document.activeElement)
		if (focused.closest('.go-given')) focused.focus({ preventScroll: true });
}
// takes back a Go this page gave, from the line that stands in its row's place or from its side panel; one press, as giving it again undoes it
async function takeGoBack(b: HTMLElement): Promise<void> {
	const target = b.dataset.ctake;
	if (target === undefined || b.getAttribute('aria-disabled') === 'true') return;
	const named = b.dataset.cnamed ?? target;
	attr(b, 'aria-disabled', 'true');
	const r = await fleetPost('takeBack', target);
	attr(b, 'aria-disabled', 'false');
	const given = goGiven.get(target);
	if (r.ok) goGiven.delete(target);
	else if (given) given.fault = r.text;
	for (const out of document.querySelectorAll<HTMLElement>('[data-ctakesaid]'))
		if (out.dataset.ctakesaid === target) {
			out.hidden = r.ok;
			out.textContent = r.ok ? '' : r.text;
			out.dataset.ok = String(r.ok);
		}
	drawGiven();
	fleetSay(r.ok ? TAKE_BACK.done + ' from ' + named : r.text);
}
// the families of Your move whose Show more is open, kept across a live swap
const rowsOpen = new Set<string>();
function applyRows(): void {
	for (const b of document.querySelectorAll<HTMLElement>('button[data-cmore]')) {
		const open = rowsOpen.has(b.dataset.cmore ?? '');
		const family = b.closest<HTMLElement>('.cfam');
		if (family) family.dataset.open = String(open);
		attr(b, 'aria-expanded', String(open));
		const words = open ? 'Show fewer' : (b.dataset.cwords ?? '');
		if (b.textContent !== words) b.textContent = words;
	}
}
// opens the family that hides a row, before something moves to that row
function showRow(row: Element): void {
	const more = row.closest('.cfam')?.querySelector<HTMLElement>('button[data-cmore]');
	if (!more) return;
	rowsOpen.add(more.dataset.cmore ?? '');
	applyRows();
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
	// read before the first press, as a live event may take a row away before the last one is answered
	const places = targets.map(goPlace);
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
		if (r.ok) {
			given.push(name);
			const place = places[i];
			if (place) keepGiven(target, name, place);
		} else failed.push(one === undefined ? name + ': ' + r.text : r.text);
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
function goClick(t: Element | null, e: MouseEvent): void {
	const more = t ? t.closest<HTMLElement>('button[data-cmore]') : null;
	if (more) {
		const family = more.dataset.cmore ?? '';
		if (!rowsOpen.delete(family)) rowsOpen.add(family);
		applyRows();
	}
	const back = t ? t.closest<HTMLElement>('button[data-ctake]') : null;
	if (back) void takeGoBack(back);
	const b = t ? t.closest<HTMLElement>(GO_BUTTONS) : null;
	const key = b ? goKey(b) : null;
	const confirmed = goArmed !== null && goArmed === key;
	// a double-click is one press: its second click leaves the button asking. The keyboard's click has no count (`detail` 0), so its second press always stands.
	if (confirmed && (e.detail > 1 || (e.detail > 0 && e.timeStamp - goArmedAt < GO_SETTLE_MS)))
		return;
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
	goArmedAt = e.timeStamp;
	applyGo();
}
if (typeof document.addEventListener === 'function') {
	document.addEventListener('click', (e) =>
		goClick(e.target instanceof Element ? e.target : null, e)
	);
	// a held Enter presses over and over: only its first press counts
	document.addEventListener('keydown', (e) => {
		if (e.repeat && e.target instanceof Element && e.target.closest(GO_BUTTONS)) e.preventDefault();
	});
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
