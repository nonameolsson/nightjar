// the filters, the opened Features and the switch that opens them all, as local storage keeps them
type FleetState = {
	states: string[];
	need: boolean;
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
// the button pressed once and waiting for its second press, by its line and action; every action asks (FLEET_ASK), and an ask left alone is called off after a while, by Escape, or by focus leaving it
let fleetArmed: { key: string | null; action: string | null | undefined } | null = null;
// how long an ask waits for its second press
const FLEET_ARMED_MS = 5000;
let fleetArmTimer: ReturnType<typeof setTimeout> | undefined;
function disarm() {
	if (fleetArmTimer !== undefined) clearTimeout(fleetArmTimer);
	fleetArmTimer = undefined;
	if (fleetArmed === null) return;
	fleetArmed = null;
	showArmed();
}
function arm(armed: { key: string | null; action: string | null | undefined }) {
	fleetArmed = armed;
	showArmed();
	if (fleetArmTimer !== undefined) clearTimeout(fleetArmTimer);
	fleetArmTimer = setTimeout(disarm, FLEET_ARMED_MS);
}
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
		// the label a screen reader hears says the ask too, as the words on the button do
		if (b.dataset.fnamed !== undefined && b.setAttribute)
			b.setAttribute('aria-label', b.textContent + ' ' + b.dataset.fnamed);
	}
}
// what each press said, by the line it was made on, kept across a live swap
const fleetResults: Record<string, { ok: boolean; text: string } | undefined> = {};
let fleetState: FleetState = {
	states: [],
	need: false,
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
			need: field('need') === true,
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
	// the strip's switches look alike, so they add up alike: a line shows when it is any pressed switch's (it needs you, or its latest Build's state is one pressed), and every line shows with none pressed
	const switched = fleetState.states.length > 0 || fleetState.need;
	const picked = (d: DOMStringMap) =>
		!switched ||
		(fleetState.need && d.need !== undefined) ||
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
	const opened = (k: string | undefined) =>
		fleetState.all || (k !== undefined && fleetState.open.includes(k));
	// a line's reason row goes with its line
	for (const w of document.querySelectorAll<HTMLElement>('tr[data-fwhy]'))
		w.hidden = !shown.has(w.dataset.fwhy);
	for (const h of document.querySelectorAll<HTMLElement>('tr[data-fbuilds]'))
		h.hidden = !shown.has(h.dataset.fbuilds) || !opened(h.dataset.fbuilds);
	for (const b of document.querySelectorAll<HTMLElement>('button[data-fopen]'))
		attr(b, 'aria-expanded', String(opened(b.dataset.fopen)));
	// a shelf whose every line a filter hides goes too, its heading with it
	const repos = new Set(lines.filter((l) => !l.hidden).map((l) => l.dataset.repo));
	for (const s of document.querySelectorAll<HTMLElement>('[data-shelf]'))
		s.hidden = !repos.has(s.dataset.shelf);
	// a Sweep chosen leaves only its grid, as it leaves only its Features
	for (const g of document.querySelectorAll<HTMLElement>('[data-sweepgrid]'))
		g.hidden = fleetState.sweep !== '' && g.dataset.sweepgrid !== fleetState.sweep;
	const filtered =
		fleetState.states.length > 0 ||
		fleetState.need ||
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
	for (const b of document.querySelectorAll<HTMLElement>('button[data-fneed]'))
		on(b, fleetState.need);
	showFleetResults();
	if (fleetArmed !== null) showArmed();
}
const fleetRowKey = (tr: HTMLElement) =>
	JSON.stringify([tr.dataset.repo, tr.dataset.feature, tr.dataset.nth]);
// writes each line's result where its line says it
function showFleetResults() {
	// a page the server drew has every result hidden, so with nothing pressed there is nothing to write
	if (Object.keys(fleetResults).length === 0) return;
	for (const tr of document.querySelectorAll<HTMLElement>('tr[data-fline]')) {
		const out = 'querySelector' in tr ? tr.querySelector<HTMLElement>('[data-fresult]') : null;
		if (!out) continue;
		const r = fleetResults[fleetRowKey(tr)];
		out.hidden = !r;
		out.textContent = r ? r.text : '';
		out.dataset.ok = r ? String(r.ok) : '';
	}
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
// a press on Stop, Give the Go or Take over: the page posts it to its own server, which asks the run to stop the Build or puts the Signal on in the person's name, and the line says how it went
async function fleetAct(button: HTMLElement) {
	const tr = button.closest('tr');
	const action = button.dataset.faction;
	const target = button.dataset.ftarget;
	if (!tr || action === undefined || target === undefined || !FLEET_DONE[action]) return;
	const key = fleetRowKey(tr);
	for (const b of tr.querySelectorAll<HTMLButtonElement>('button[data-faction]')) b.disabled = true;
	fleetResults[key] = { ok: true, text: 'Working' };
	showFleetResults();
	let result: { ok: boolean; text: string };
	try {
		const res = await fetch(ACTION_PATH + action + '?feature=' + encodeURIComponent(target), {
			method: 'POST'
		});
		const said = await fleetWhy(res);
		result = res.ok
			? { ok: true, text: FLEET_DONE[action] }
			: {
					ok: false,
					text: String(FLEET_FAILED[action]) + ': ' + (said || unansweredWhy(res.status))
				};
	} catch {
		result = { ok: false, text: String(FLEET_FAILED[action]) + ': ' + unansweredWhy(0) };
	}
	fleetResults[key] = result;
	// only this line's: another line's press may still be in flight
	for (const b of tr.querySelectorAll<HTMLButtonElement>('button[data-faction]'))
		b.disabled = false;
	showFleetResults();
}
// a press on one of the chips, a Feature's open button, the switch that opens them all, or an action; true when it was one
function fleetClick(t: Element | null): boolean {
	// each repo's spend lies over the lines while it is open, so a click anywhere else closes it
	if (!(t && t.closest('details.spend'))) closeSpend(false);
	const act = t && t.closest<HTMLElement>('[data-faction]');
	const tr = act && act.closest('tr');
	const key = tr ? fleetRowKey(tr) : null;
	const action = act ? act.dataset.faction : null;
	const confirmed = fleetArmed !== null && fleetArmed.key === key && fleetArmed.action === action;
	disarm();
	if (act) {
		if (action != null && FLEET_ASK[action] && !confirmed) arm({ key, action });
		else void fleetAct(act);
		return true;
	}
	const chip = t && t.closest<HTMLElement>('[data-fchip]');
	const opener = t && t.closest<HTMLElement>('[data-fopen]');
	const all = t && t.closest('[data-fall]');
	const need = t && t.closest('[data-fneed]');
	const clear = t && t.closest('[data-fclear]');
	if (clear) {
		fleetState = {
			...fleetState,
			states: [],
			need: false,
			range: 'any',
			repo: '',
			feature: '',
			base: '',
			sweep: ''
		};
	} else if (need) {
		fleetState = { ...fleetState, need: !fleetState.need };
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
// The Fleet's keys, when the Fleet shows and focus is not in a menu: j and k (or the arrows, on a line's open button) move to the next and the previous line shown, onto its open button, and o opens or closes the line focus is in; Escape calls off a press waiting for its second. Each line is one stop for them, as its run of marks is out of the Tab order.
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
