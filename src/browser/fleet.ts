// the filters, the opened Features and the switch that opens them all, as local storage keeps them
type FleetState = {
	states: string[];
	look: boolean;
	range: string;
	repo: string;
	feature: string;
	base: string;
	sweep: string;
	all: boolean;
	open: string[];
};
type FleetMenu = 'repo' | 'feature' | 'base' | 'sweep';
const FLEET_MENUS = ['repo', 'feature', 'base', 'sweep'] as const satisfies readonly FleetMenu[];
// the menu a `data-ffilter` names, or undefined for none of them
const fleetMenu = (name: string | undefined): FleetMenu | undefined =>
	FLEET_MENUS.find((m) => m === name);
// the button pressed once and waiting for its second press, by its line and action (a reason row's Give the Go to every Feature with its Cause by `batch <Cause>`); every action asks (FLEET_ASK), and the ask stays until the second press, Escape, a click elsewhere, or focus leaving it, never on a clock
let fleetArmed: { key: string | null; action: string | null | undefined } | null = null;
function disarm() {
	if (fleetArmed === null) return;
	fleetArmed = null;
	showArmed();
}
function arm(armed: { key: string | null; action: string | null | undefined }) {
	fleetArmed = armed;
	showArmed();
}
// the words of a reason row's button that gives the Go to every Feature with its Cause, at rest and asking
const batchWords = (n: number, armed: boolean) =>
	armed
		? 'Give the Go to ' + String(n) + ' Features?'
		: 'Give the Go to the ' + String(n) + ' Features with this Cause';
function showArmed() {
	for (const b of document.querySelectorAll<HTMLElement>('button[data-faction]')) {
		const tr = b.closest('tr');
		const armed =
			fleetArmed !== null &&
			tr !== null &&
			fleetArmed.key === fleetRowKey(tr) &&
			fleetArmed.action === b.dataset.faction;
		b.dataset.armed = String(armed);
		// the selector holds the attribute, so it is there
		const action = b.dataset.faction ?? '';
		b.textContent = (armed ? FLEET_ASK[action] : FLEET_BUTTON[action]) ?? '';
		// the label a screen reader hears says the ask too, as the words on the button do, and how to answer it
		if (b.dataset.fnamed !== undefined && b.setAttribute)
			b.setAttribute(
				'aria-label',
				b.textContent + ' ' + b.dataset.fnamed + (armed ? '. ' + (FLEET_AGAIN[action] ?? '') : '')
			);
	}
	for (const b of document.querySelectorAll<HTMLElement>('button[data-fbatch]')) {
		const armed = fleetArmed !== null && fleetArmed.key === 'batch ' + String(b.dataset.fbatch);
		b.dataset.armed = String(armed);
		b.textContent = batchWords((b.dataset.ftargets ?? '').split(' ').length, armed);
		if (b.setAttribute)
			b.setAttribute(
				'aria-label',
				b.textContent + (armed ? '. ' + (FLEET_AGAIN.giveGo ?? '') : '')
			);
	}
}
// what each press said, by the line it was made on, kept across a live swap; `working` while the press is on its way, and while a Stop is ending its Build
const fleetResults: Record<
	string,
	{ ok: boolean; text: string; working?: boolean; lstate?: string } | undefined
> = {};
// the lines a press is on its way from, by their key: a second press there waits for the first's answer
const fleetBusy = new Set<string>();
// the lines the filters show, by their `data-fline`, as the last `applyFleet` left them; null before it ran
let fleetShown: Set<string | undefined> | null = null;
// A press that went through, until its line is seen again or seen gone: a line it took off the Fleet (a Take over on a Queued line, a Stop whose Feature left) is said in the notice by the count, with Give the Go to undo it
let fleetLeft: {
	line: string;
	result: string;
	feature: string;
	named: string;
	action: string;
	at: number;
} | null = null;
// What the notice pinned at the foot of the Fleet says, the Feature its Give the Go would undo for, and whether it is a fault; it stays until dismissed or the next press, never on a clock, so its undo cannot run out under a person who has to reach it
let fleetNotice: {
	text: string;
	today: boolean;
	undo: string | null;
	named: string;
	fault: boolean;
} | null = null;
// a press from the notice or a reason row on its way, which a second press waits for
let fleetNoticeBusy = false;
// Where focus was among the Fleet's lines, so a live swap that drew its button away puts it back: an action's button by its line and action, the line after it in case the line leaves, or a button of the notice
let fleetFocus: { line: string; action: string; next: string | null } | { notice: string } | null =
	null;
let fleetState: FleetState = {
	states: [],
	look: false,
	range: 'any',
	repo: '',
	feature: '',
	base: '',
	sweep: '',
	all: false,
	open: []
};
try {
	const stored = localStorage.getItem('nightjar-fleet');
	const kept: unknown = stored === null ? null : JSON.parse(stored);
	if (typeof kept === 'object' && kept !== null) {
		const field = (name: string): unknown => Reflect.get(kept, name);
		const text = (v: unknown) => (typeof v === 'string' ? v : '');
		const texts = (v: unknown): string[] =>
			Array.isArray(v) ? v.filter((k: unknown): k is string => typeof k === 'string') : [];
		const range = field('range');
		fleetState = {
			states: texts(field('states')).filter((s) => FLEET_STATES.includes(s)),
			look: field('look') === true,
			range: typeof range === 'string' && Object.hasOwn(FLEET_RANGES, range) ? range : 'any',
			repo: text(field('repo')),
			feature: text(field('feature')),
			base: text(field('base')),
			sweep: text(field('sweep')),
			all: field('all') === true,
			open: texts(field('open'))
		};
	}
} catch {}
function saveFleet() {
	try {
		localStorage.setItem('nightjar-fleet', JSON.stringify(fleetState));
	} catch {}
}
// A repo in the address (`/?repo=<name>#fleet`, the sidebar's link to one repo) is the choice of the Repo filter, over the one kept in the browser, and is kept as a choice made in the menu is; `?repo=` alone is no repo. The address then goes back to the view alone, so a later reload does not set the menu again over what the person chose since. A repo the Fleet does not list is dropped by `applyFleet`, as a stored one is.
try {
	const asked = new URLSearchParams(location.search).get('repo');
	if (asked !== null) {
		fleetState = { ...fleetState, repo: asked };
		saveFleet();
		history.replaceState(null, '', location.pathname + location.hash);
	}
} catch {}
function applyFleet() {
	for (const sel of document.querySelectorAll<HTMLSelectElement>('select[data-ffilter]')) {
		if (sel.dataset.ffilter === 'range') {
			sel.value = fleetState.range;
			continue;
		}
		const k = fleetMenu(sel.dataset.ffilter);
		if (k === undefined) continue;
		const options: HTMLOptionElement[] = sel.options ? Array.from(sel.options) : [];
		if (fleetState[k] !== '' && !options.some((o) => o.value === fleetState[k])) {
			fleetState[k] = '';
			saveFleet();
		}
		sel.value = fleetState[k];
	}
	// the sidebar's own repo select shows the repo the Repo filter holds, once the filter has dropped one the Fleet does not list
	for (const side of document.querySelectorAll<HTMLSelectElement>('select[data-side-repos]'))
		side.value = fleetState.repo;
	const now = Date.now();
	// the range is one FLEET_RANGES has, as the read above keeps it; 0 is no range
	const within = FLEET_RANGES[fleetState.range] ?? 0;
	const lines = Array.from(document.querySelectorAll<HTMLElement>('tr[data-fline]'));
	// a Feature opened that the Fleet no longer lists is forgotten, so the stored list does not grow without end
	if (lines.length > 0) {
		const keys = new Set(lines.map((l) => l.dataset.fline));
		const open = fleetState.open.filter((k) => keys.has(k));
		if (open.length !== fleetState.open.length) {
			fleetState = { ...fleetState, open };
			saveFleet();
		}
	}
	// the strip's switches look alike, so they add up alike: a line shows when it is any pressed switch's (it is to look at, or its latest Build's state is one pressed), and every line shows with none pressed
	const switched = fleetState.states.length > 0 || fleetState.look;
	const picked = (d: DOMStringMap) =>
		!switched ||
		(fleetState.look && d.look !== undefined) ||
		(d.lstate !== undefined && fleetState.states.includes(d.lstate));
	// a Feature whose latest Build is in a Slot, or waiting for one, is current, so no range hides it
	const shows = (d: DOMStringMap) =>
		picked(d) &&
		(fleetState.repo === '' || d.repo === fleetState.repo) &&
		(fleetState.feature === '' || d.feature === fleetState.feature) &&
		(fleetState.base === '' || (d.bases || '').split(' ').includes(fleetState.base)) &&
		(fleetState.sweep === '' || d.sweep === fleetState.sweep) &&
		(within === 0 ||
			d.lstate === 'queued' ||
			d.lstate === 'building' ||
			!d.started ||
			now - Date.parse(d.started) <= within);
	const shown = new Set<string | undefined>();
	for (const l of lines) {
		l.hidden = !shows(l.dataset);
		if (!l.hidden) shown.add(l.dataset.fline);
	}
	fleetShown = shown;
	const opened = (k: string | undefined) =>
		fleetState.all || (k !== undefined && fleetState.open.includes(k));
	// a line's reason row goes with its line
	for (const w of document.querySelectorAll<HTMLElement>('tr[data-fwhy]'))
		w.hidden = !shown.has(w.dataset.fwhy);
	for (const h of document.querySelectorAll<HTMLElement>('tr[data-fbuilds]'))
		h.hidden = !shown.has(h.dataset.fbuilds) || !opened(h.dataset.fbuilds);
	for (const b of document.querySelectorAll<HTMLElement>('button[data-fopen]')) {
		const open = opened(b.dataset.fopen);
		attr(b, 'aria-expanded', String(open));
		// its words say what its next press does, as the switch that opens them all does
		const flip = (text: string | null) =>
			text === null ? null : (open ? 'Hide' : 'Show') + text.replace(/^(Show|Hide)/, '');
		const label = flip(b.getAttribute ? b.getAttribute('aria-label') : null);
		const title = flip(b.getAttribute ? b.getAttribute('title') : null);
		if (label !== null) attr(b, 'aria-label', label);
		if (title !== null) attr(b, 'title', title);
	}
	// a shelf whose every line a filter hides goes too, its heading with it
	const repos = new Set(lines.filter((l) => !l.hidden).map((l) => l.dataset.repo));
	for (const s of document.querySelectorAll<HTMLElement>('[data-shelf]'))
		s.hidden = !repos.has(s.dataset.shelf);
	// a Sweep chosen leaves only its grid, as it leaves only its Features
	for (const g of document.querySelectorAll<HTMLElement>('[data-sweepgrid]'))
		g.hidden = fleetState.sweep !== '' && g.dataset.sweepgrid !== fleetState.sweep;
	const filtered =
		fleetState.states.length > 0 ||
		fleetState.look ||
		fleetState.range !== 'any' ||
		fleetState.repo !== '' ||
		fleetState.feature !== '' ||
		fleetState.base !== '' ||
		fleetState.sweep !== '';
	for (const b of document.querySelectorAll<HTMLElement>('button[data-fclear]'))
		b.hidden = !filtered;
	// every line hidden by the filters says so where the lines were, with a way back
	for (const n of document.querySelectorAll<HTMLElement>('[data-fnone]'))
		n.hidden = lines.length === 0 || shown.size > 0;
	for (const n of document.querySelectorAll('[data-fshown]'))
		n.textContent = filtered
			? 'Showing ' +
				String(shown.size) +
				' of ' +
				String(lines.length) +
				(lines.length === 1 ? ' Feature' : ' Features')
			: '';
	const on = (b: HTMLElement, yes: boolean) => {
		b.dataset.on = String(yes);
		attr(b, 'aria-pressed', b.dataset.on);
	};
	for (const b of document.querySelectorAll<HTMLElement>('button[data-fchip]'))
		on(b, b.dataset.fchip !== undefined && fleetState.states.includes(b.dataset.fchip));
	// the switch that opens every Feature says what its next press does
	for (const b of document.querySelectorAll<HTMLElement>('button[data-fall]')) {
		const words = fleetState.all ? FLEET_ALL.hide : FLEET_ALL.show;
		if (b.textContent !== words) b.textContent = words;
	}
	for (const b of document.querySelectorAll<HTMLElement>('button[data-flook]'))
		on(b, fleetState.look);
	showFleetResults();
	if (fleetArmed !== null) showArmed();
	seeLeft();
	drawNotice();
	restoreFleetFocus();
}
const fleetRowKey = (tr: HTMLElement) =>
	JSON.stringify([tr.dataset.repo, tr.dataset.feature, tr.dataset.nth]);
// writes each line's result on the row beneath it, which shows while it has one and its line shows
function showFleetResults() {
	// a page the server drew has every result row hidden, so with nothing pressed there is nothing to write
	if (Object.keys(fleetResults).length === 0) return;
	for (const tr of document.querySelectorAll<HTMLElement>('tr[data-fres]')) {
		const key = fleetRowKey(tr);
		// a result speaks of the line as it was pressed: once its latest Build's state moves on (a Stop that went through turns it Stopped), the line says it, and the row goes
		const said = fleetResults[key];
		if (
			said !== undefined &&
			!fleetBusy.has(key) &&
			said.lstate !== undefined &&
			tr.dataset.lstate !== undefined &&
			tr.dataset.lstate !== said.lstate
		)
			fleetResults[key] = undefined;
		const r = fleetResults[key];
		tr.hidden = !r || (fleetShown !== null && !fleetShown.has(tr.dataset.fres));
		const out = 'querySelector' in tr ? tr.querySelector<HTMLElement>('[data-fresult]') : null;
		if (!out) continue;
		out.textContent = r ? r.text : '';
		out.dataset.ok = r ? String(r.ok) : '';
		out.dataset.working = r && r.working === true ? 'true' : 'false';
		// a fault stays until its line moves on, or the person dismisses it
		const dismiss =
			'querySelector' in tr ? tr.querySelector<HTMLElement>('[data-fresdismiss]') : null;
		if (dismiss) dismiss.hidden = !r || r.ok;
	}
}
// says a sentence to a screen reader through the page's one live region, cleared first so the same words are read again
function fleetSay(text: string) {
	if (!document.getElementById) return;
	// an open drawer is modal, so what is outside it is not read out: the drawer's own status says it then
	const drawer = document.getElementById('feature');
	const inside = drawer?.hasAttribute('open') === true && document.getElementById('feature-said');
	const region = inside || document.getElementById('live');
	if (!region) return;
	region.textContent = '';
	setTimeout(() => {
		region.textContent = text;
	}, 50);
}
// a line a press went through on that the Fleet no longer draws: the notice says where it went, with Give the Go to undo a Take over or a Stop; a line still drawn after a while is let go
function seeLeft() {
	const left = fleetLeft;
	if (left === null) return;
	const lines = Array.from(document.querySelectorAll<HTMLElement>('tr[data-fline]'));
	if (lines.some((l) => l.dataset.fline === left.line)) {
		if (Date.now() - left.at > 30_000) fleetLeft = null;
		return;
	}
	fleetLeft = null;
	// the notice says it now, so a line the undo brings back does not say it again
	fleetResults[left.result] = undefined;
	const undoable = left.action === 'takeOver' || left.action === 'stop';
	const text =
		(FLEET_DONE[left.action] ?? '') +
		' ' +
		left.named +
		(undoable ? '. It left the Fleet and waits on you on ' : '. It left the Fleet.');
	showNotice({
		text,
		today: undoable,
		undo: undoable ? left.feature : null,
		named: left.named,
		fault: false
	});
}
// shows the notice and says it to a screen reader
function showNotice(notice: NonNullable<typeof fleetNotice>) {
	fleetNotice = notice;
	drawNotice();
	fleetSay(notice.text + (notice.today ? 'Today.' : ''));
}
// draws the notice by the count from what it says now, as the server draws it empty and hidden
function drawNotice() {
	for (const box of document.querySelectorAll<HTMLElement>('[data-fnotice]')) {
		const n = fleetNotice;
		box.hidden = n === null;
		if (box.dataset.ok !== undefined || n === null) {
			box.textContent = '';
			delete box.dataset.ok;
		}
		if (n === null) continue;
		box.dataset.ok = String(!n.fault);
		const said = document.createElement('p');
		said.textContent = n.text;
		if (n.today) {
			const today = document.createElement('a');
			today.href = '#today';
			today.dataset.view = 'today';
			today.textContent = 'Today';
			said.append(today, '.');
		}
		box.append(said);
		if (n.undo !== null) {
			const undo = document.createElement('button');
			undo.type = 'button';
			undo.className = 'fact';
			undo.dataset.fundo = n.undo;
			undo.dataset.fnamed = n.named;
			undo.textContent = FLEET_BUTTON.giveGo ?? '';
			undo.setAttribute('aria-label', undo.textContent + ' ' + n.named + ' again');
			box.append(undo);
		}
		const dismiss = document.createElement('button');
		dismiss.type = 'button';
		dismiss.className = 'fdismiss';
		dismiss.dataset.fdismiss = '';
		dismiss.textContent = 'Dismiss';
		box.append(dismiss);
	}
}
// the line after `line` among those shown, else the one before it: where focus goes when a press takes its line away
function nextLine(line: HTMLElement): string | null {
	const shown = Array.from(document.querySelectorAll<HTMLElement>('tr[data-fline]')).filter(
		(l) => !l.hidden
	);
	const at = shown.indexOf(line);
	const next = shown[at + 1] ?? shown[at - 1];
	return next?.dataset.fline ?? null;
}
// remembers which of the Fleet's buttons has focus, so a live swap or a press that drew it away puts focus back where it belongs
function noteFleetFocus(t: EventTarget | null) {
	const el = t instanceof HTMLElement ? t : null;
	const line = el ? el.closest<HTMLElement>('tr[data-fline]') : null;
	if (el && line && el.dataset.faction !== undefined && line.dataset.fline !== undefined) {
		fleetFocus = { line: line.dataset.fline, action: el.dataset.faction, next: nextLine(line) };
		return;
	}
	if (el && el.closest('[data-fnotice]')) {
		fleetFocus = { notice: el.dataset.fundo !== undefined ? 'fundo' : 'fdismiss' };
		return;
	}
	fleetFocus = null;
}
// Puts focus back where `fleetFocus` says when a live swap drew its button away: when nothing holds focus, or when the swap's morph turned the focused button into another line's (a line that left hands its nodes to the line after it): on the same action of the same line, else on that line's open button, else on the open button of the line after it, else on the count's switch; a notice's button on its twin
function restoreFleetFocus() {
	const want = fleetFocus;
	const at = document.activeElement;
	if (want === null) return;
	const lost = !at || at === document.body;
	if ('notice' in want) {
		const back = document.querySelector<HTMLElement>('[data-fnotice] [data-' + want.notice + ']');
		if (lost && back) back.focus();
		return;
	}
	const on = at instanceof HTMLElement ? at.closest<HTMLElement>('tr[data-fline]') : null;
	const moved =
		at instanceof HTMLElement &&
		(at.dataset.faction !== want.action || (on !== null && on.dataset.fline !== want.line));
	if (!lost && !moved) return;
	const lines = Array.from(document.querySelectorAll<HTMLElement>('tr[data-fline]'));
	const same = lines.find((l) => l.dataset.fline === want.line && !l.hidden);
	const button = same
		? Array.from(same.querySelectorAll<HTMLElement>('button[data-faction]')).find(
				(b) => b.dataset.faction === want.action
			) || same.querySelector<HTMLElement>('button[data-fopen]')
		: undefined;
	if (button) {
		button.focus();
		return;
	}
	const next = lines.find((l) => l.dataset.fline === want.next && !l.hidden);
	const opener =
		(next && next.querySelector<HTMLElement>('button[data-fopen]')) ||
		document.querySelector<HTMLElement>('button[data-fall]');
	if (opener) opener.focus();
}
// why the page's server refused a press, as its answer says; nothing when it says none
async function fleetWhy(res: Response): Promise<string> {
	try {
		const body: unknown = await res.json();
		return typeof body === 'object' &&
			body !== null &&
			'why' in body &&
			typeof body.why === 'string'
			? body.why
			: '';
	} catch {
		return '';
	}
}
// posts one action on one Feature to the page's own server, and says how it went
async function fleetPost(action: string, target: string): Promise<{ ok: boolean; text: string }> {
	const failed = action === 'takeBack' ? TAKE_BACK.failed : String(FLEET_FAILED[action]);
	try {
		const res = await fetch(ACTION_PATH + action + '?feature=' + encodeURIComponent(target), {
			method: 'POST'
		});
		const said = await fleetWhy(res);
		return res.ok
			? { ok: true, text: action === 'takeBack' ? TAKE_BACK.done : String(FLEET_DONE[action]) }
			: {
					ok: false,
					text: failed + ': ' + (said || unansweredWhy(res.status))
				};
	} catch {
		return { ok: false, text: failed + ': ' + unansweredWhy(0) };
	}
}
// marks a line's buttons as waiting on a press's answer, which keeps focus on them, as a disabled button would drop it
function busy(tr: Element, on: boolean) {
	for (const b of tr.querySelectorAll<HTMLElement>('button[data-faction]'))
		if (b.setAttribute) b.setAttribute('aria-disabled', String(on));
}
// a press on Stop, Give the Go or Take over: the page posts it to its own server, which asks the run to stop the Build or puts the Signal on in the person's name, and the row beneath the line says how it went, first what is on its way ("Stopping #283, Invoice PDFs…")
async function fleetAct(button: HTMLElement) {
	const tr = button.closest('tr');
	const action = button.dataset.faction;
	const target = button.dataset.ftarget;
	if (!tr || action === undefined || target === undefined || !FLEET_DONE[action]) return;
	const key = fleetRowKey(tr);
	if (fleetBusy.has(key)) return;
	fleetBusy.add(key);
	busy(tr, true);
	const named = button.dataset.fnamed ?? target;
	const lstate = tr.dataset.lstate;
	// a new press makes the last notice old news
	fleetNotice = null;
	drawNotice();
	fleetResults[key] = {
		ok: true,
		text: String(FLEET_WORKING[action]) + ' ' + named + '…',
		working: true,
		...(lstate === undefined ? {} : { lstate })
	};
	showFleetResults();
	const result = await fleetPost(action, target);
	// a Stop that went through goes on saying what is on its way, with the Building mark, until the line turns Stopped
	const ending = result.ok && action === 'stop';
	fleetResults[key] = {
		...result,
		...(ending ? { text: String(FLEET_WORKING[action]) + ' ' + named + '…' } : {}),
		working: ending,
		...(lstate === undefined ? {} : { lstate })
	};
	fleetBusy.delete(key);
	// only this line's: another line's press may still be in flight
	busy(tr, false);
	if (result.ok && tr.dataset.fline !== undefined)
		fleetLeft = {
			line: tr.dataset.fline,
			result: key,
			feature: target,
			named,
			action,
			at: Date.now()
		};
	showFleetResults();
	seeLeft();
	restoreFleetFocus();
}
// Give the Go to each Feature a reason row names as sharing its Cause, one after another, and the notice by the count says how it went
async function fleetBatch(button: HTMLElement) {
	if (fleetNoticeBusy) return;
	fleetNoticeBusy = true;
	const targets = (button.dataset.ftargets ?? '').split(' ').filter(Boolean);
	const names = (button.dataset.fnamed ?? '').split('; ');
	const given: string[] = [];
	const failed: string[] = [];
	for (const [i, target] of targets.entries()) {
		showNotice({
			text:
				String(FLEET_WORKING.giveGo) +
				' ' +
				String(i + 1) +
				' of ' +
				String(targets.length) +
				' Features…',
			today: false,
			undo: null,
			named: '',
			fault: false
		});
		const r = await fleetPost('giveGo', target);
		if (r.ok) given.push(names[i] ?? target);
		else failed.push((names[i] ?? target) + ': ' + r.text);
	}
	fleetNoticeBusy = false;
	const text =
		(given.length > 0 ? String(FLEET_DONE.giveGo) + ' to ' + given.join(' and ') + '.' : '') +
		(failed.length > 0 ? (given.length > 0 ? ' ' : '') + failed.join('. ') + '.' : '');
	showNotice({ text, today: false, undo: null, named: '', fault: failed.length > 0 });
}
// Give the Go from the notice, undoing a Take over or a Stop that took its line off the Fleet: one press, as it puts back what the person just took away
async function fleetUndo(button: HTMLElement) {
	const target = button.dataset.fundo;
	if (target === undefined || fleetNoticeBusy) return;
	fleetNoticeBusy = true;
	if (button.setAttribute) button.setAttribute('aria-disabled', 'true');
	const named = button.dataset.fnamed ?? target;
	const r = await fleetPost('giveGo', target);
	fleetNoticeBusy = false;
	showNotice({
		text: r.ok ? String(FLEET_DONE.giveGo) + ' to ' + named + ': it is back in the Queue.' : r.text,
		today: false,
		undo: null,
		named,
		fault: !r.ok
	});
}
// a press on one of the chips, a Feature's open button, the switch that opens them all, or an action; true when it was one
function fleetClick(t: Element | null): boolean {
	// each repo's spend lies over the lines while it is open, so a click anywhere else closes it
	if (!(t && t.closest('details.spend'))) closeSpend(false);
	const act = t && t.closest<HTMLElement>('[data-faction]');
	const tr = act && act.closest('tr');
	const key = tr ? fleetRowKey(tr) : null;
	const action = act ? act.dataset.faction : null;
	const batch = t && t.closest<HTMLElement>('[data-fbatch]');
	const batchKey = batch ? 'batch ' + String(batch.dataset.fbatch) : null;
	const confirmed =
		fleetArmed !== null &&
		(batch ? fleetArmed.key === batchKey : fleetArmed.key === key && fleetArmed.action === action);
	disarm();
	if (act) {
		if (action != null && FLEET_ASK[action] && !confirmed) arm({ key, action });
		else void fleetAct(act);
		return true;
	}
	if (batch) {
		if (confirmed) void fleetBatch(batch);
		else arm({ key: batchKey, action: 'giveGo' });
		return true;
	}
	const undo = t && t.closest<HTMLElement>('[data-fundo]');
	if (undo) {
		void fleetUndo(undo);
		return true;
	}
	const resDismiss = t && t.closest<HTMLElement>('[data-fresdismiss]');
	const resRow = resDismiss && resDismiss.closest<HTMLElement>('tr');
	if (resRow) {
		fleetResults[fleetRowKey(resRow)] = undefined;
		showFleetResults();
		return true;
	}
	if (t && t.closest('[data-fdismiss]')) {
		fleetNotice = null;
		fleetFocus = null;
		drawNotice();
		document.querySelector<HTMLElement>('button[data-fall]')?.focus();
		return true;
	}
	const chip = t && t.closest<HTMLElement>('[data-fchip]');
	const opener = t && t.closest<HTMLElement>('[data-fopen]');
	const all = t && t.closest('[data-fall]');
	const look = t && t.closest('[data-flook]');
	const clear = t && t.closest('[data-fclear]');
	if (clear) {
		fleetState = {
			...fleetState,
			states: [],
			look: false,
			range: 'any',
			repo: '',
			feature: '',
			base: '',
			sweep: ''
		};
	} else if (look) {
		fleetState = { ...fleetState, look: !fleetState.look };
	} else if (chip) {
		// the selector holds the attribute, so it is there
		const s = chip.dataset.fchip ?? '';
		fleetState = {
			...fleetState,
			states: fleetState.states.includes(s)
				? fleetState.states.filter((x) => x !== s)
				: [...fleetState.states, s]
		};
	} else if (opener) {
		const k = opener.dataset.fopen ?? '';
		// closing one Feature while every one is open leaves the others open
		const open = fleetState.all
			? Array.from(document.querySelectorAll<HTMLElement>('tr[data-fline]'))
					.map((l) => l.dataset.fline ?? '')
					.filter((x) => x !== k)
			: fleetState.open.includes(k)
				? fleetState.open.filter((x) => x !== k)
				: [...fleetState.open, k];
		fleetState = { ...fleetState, all: false, open };
	} else if (all) {
		fleetState = { ...fleetState, all: !fleetState.all };
	} else return false;
	saveFleet();
	applyFleet();
	return true;
}
// a choice in one of the menus
function fleetChange(e: Event) {
	const target = e.target;
	const menu =
		target instanceof Element ? target.closest<HTMLSelectElement>('[data-ffilter]') : null;
	if (!menu) return;
	if (menu.dataset.ffilter === 'range') {
		fleetState = {
			...fleetState,
			range: Object.hasOwn(FLEET_RANGES, menu.value) ? menu.value : 'any'
		};
	} else {
		const k = fleetMenu(menu.dataset.ffilter);
		if (k === undefined) return;
		fleetState = { ...fleetState, [k]: menu.value };
	}
	saveFleet();
	applyFleet();
}
// Closes each repo's spend where it is open, and with `refocus` puts focus back on its summary when focus was inside it; true when one was open
function closeSpend(refocus: boolean): boolean {
	let closed = false;
	for (const d of document.querySelectorAll<HTMLDetailsElement>('details.spend[open]')) {
		const inside = refocus && d.contains(document.activeElement);
		d.open = false;
		closed = true;
		if (inside) d.querySelector<HTMLElement>('summary')?.focus();
	}
	return closed;
}
// The keys that press a line's action, as the keys hint says: g gives the Go, t takes it over, s stops it; the same key again confirms, as a second press does
const FLEET_ACTION_KEYS: Record<string, string> = { g: 'giveGo', t: 'takeOver', s: 'stop' };
// The Fleet's keys, when the Fleet shows and focus is not in a menu: j and k (or the arrows, on a line's open button) move to the next and the previous line shown, onto its open button, o opens or closes the line focus is in, and g, t and s move onto its Give the Go, Take over or Stop and ask, the same key again pressing it; Escape calls off a press waiting for its second. Each line is one stop for them, as its run of marks is out of the Tab order.
function fleetKey(e: KeyboardEvent): void {
	if (e.key === 'Escape' && fleetArmed !== null) {
		disarm();
		return;
	}
	if (e.key === 'Escape' && closeSpend(true)) return;
	if (panels.dataset.view !== 'fleet' || e.ctrlKey || e.metaKey || e.altKey) return;
	const t = e.target instanceof HTMLElement ? e.target : null;
	if (t && (t.closest('input, textarea, select, [contenteditable], dialog') || t.isContentEditable))
		return;
	const onOpener = t !== null && t.matches('button[data-fopen]');
	const down = e.key === 'j' || (onOpener && e.key === 'ArrowDown');
	const up = e.key === 'k' || (onOpener && e.key === 'ArrowUp');
	const line = t ? t.closest<HTMLElement>('tr[data-fline]') : null;
	const pressKey = Object.hasOwn(FLEET_ACTION_KEYS, e.key) ? FLEET_ACTION_KEYS[e.key] : undefined;
	if (pressKey !== undefined && line) {
		const button = Array.from(line.querySelectorAll<HTMLElement>('button[data-faction]')).find(
			(b) => b.dataset.faction === pressKey
		);
		if (button) {
			e.preventDefault();
			button.focus();
			fleetClick(button);
		} else fleetSay('This line offers no ' + (FLEET_BUTTON[pressKey] ?? '') + ' now');
		return;
	}
	if (e.key === 'o' && line) {
		const opener = line.querySelector<HTMLElement>('button[data-fopen]');
		if (opener) {
			e.preventDefault();
			opener.click();
			opener.focus();
		}
		return;
	}
	if (!down && !up) return;
	const shown = Array.from(document.querySelectorAll<HTMLElement>('tr[data-fline]')).filter(
		(l) => !l.hidden && !(l.closest<HTMLElement>('[data-shelf]')?.hidden ?? false)
	);
	if (shown.length === 0) return;
	const at = line ? shown.indexOf(line) : -1;
	const next =
		shown[
			at < 0
				? down
					? 0
					: shown.length - 1
				: Math.min(shown.length - 1, Math.max(0, at + (down ? 1 : -1)))
		];
	const opener = next?.querySelector<HTMLElement>('button[data-fopen]');
	if (!opener) return;
	e.preventDefault();
	opener.focus();
	opener.scrollIntoView({ block: 'nearest' });
}
if (typeof addEventListener === 'function') {
	addEventListener('keydown', fleetKey);
	addEventListener('focusin', (e: FocusEvent) => {
		noteFleetFocus(e.target);
	});
	// a press of the pointer elsewhere lets focus go where the person put it, so a later swap does not pull it back
	addEventListener('pointerdown', (e: PointerEvent) => {
		const t = e.target instanceof Element ? e.target : null;
		if (!(t && t.closest('button[data-faction], [data-fnotice] button'))) fleetFocus = null;
	});
	// an ask is called off once focus moves from its button to something else; a live swap that draws the button again, which puts focus back on its twin, keeps it
	addEventListener('focusout', (e: FocusEvent) => {
		const left = e.target instanceof HTMLElement ? e.target : null;
		if (fleetArmed === null || !left || left.dataset.armed !== 'true') return;
		setTimeout(() => {
			const now = document.activeElement;
			if (!(now instanceof HTMLElement) || now === document.body) return;
			if (now.dataset.armed !== 'true') disarm();
		}, 0);
	});
}
