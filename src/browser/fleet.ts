// the filters, the opened Features and the switch that opens them all, as local storage keeps them
type FleetState = {
	states: string[];
	// the "to look at" switch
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
const FLEET_MENUS: readonly string[] = ['repo', 'feature', 'base', 'sweep'] satisfies FleetMenu[];
// Stop ends a running Session and Give the Go starts paid work, so each asks for a second press
const FLEET_ASK: Readonly<Record<string, string | undefined>> = {
	stop: 'Stop it?',
	giveGo: 'Give the Go?'
};
// the button pressed once and waiting for its second press, by its line and action
let fleetArmed: { key: string | null; action: string | null | undefined } | null = null;
function showArmed() {
	for (const b of document.querySelectorAll<HTMLElement>('button[data-faction]')) {
		const tr = b.closest('tr');
		const armed =
			fleetArmed !== null &&
			tr !== null &&
			fleetArmed.key === fleetRowKey(tr) &&
			fleetArmed.action === b.dataset.faction;
		b.dataset.armed = String(armed);
		const action = b.dataset.faction as string;
		b.textContent = (armed ? FLEET_ASK[action] : FLEET_BUTTON[action]) as string;
	}
}
// what each press said, by the line it was made on, kept across a live swap
const fleetResults: Record<string, { ok: boolean; text: string } | undefined> = {};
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
	const kept = JSON.parse(localStorage.getItem('nightjar-fleet') as string) as Record<
		string,
		unknown
	> | null;
	if (kept && typeof kept === 'object') {
		const text = (v: unknown) => (typeof v === 'string' ? v : '');
		fleetState = {
			states: Array.isArray(kept.states)
				? (kept.states as unknown[]).filter((s): s is string => FLEET_STATES.includes(s as string))
				: [],
			look: kept.look === true,
			range:
				typeof kept.range === 'string' && Object.hasOwn(FLEET_RANGES, kept.range)
					? kept.range
					: 'any',
			repo: text(kept.repo),
			feature: text(kept.feature),
			base: text(kept.base),
			sweep: text(kept.sweep),
			all: kept.all === true,
			open: Array.isArray(kept.open)
				? (kept.open as unknown[]).filter((k): k is string => typeof k === 'string')
				: []
		};
	}
} catch {}
function saveFleet() {
	try {
		localStorage.setItem('nightjar-fleet', JSON.stringify(fleetState));
	} catch {}
}
function applyFleet() {
	for (const sel of document.querySelectorAll<HTMLSelectElement>('select[data-ffilter]')) {
		const k = sel.dataset.ffilter as FleetMenu | 'range';
		if (k === 'range') {
			sel.value = fleetState.range;
			continue;
		}
		if (!FLEET_MENUS.includes(k)) continue;
		if (
			fleetState[k] !== '' &&
			!Array.from(sel.options || ([] as HTMLOptionElement[])).some((o) => o.value === fleetState[k])
		) {
			fleetState[k] = '';
			saveFleet();
		}
		sel.value = fleetState[k];
	}
	const now = Date.now();
	const within = FLEET_RANGES[fleetState.range] as number;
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
	// a Feature whose latest Build is in a Slot, or waiting for one, is current, so no range hides it
	const shows = (d: DOMStringMap) =>
		(fleetState.states.length === 0 || fleetState.states.includes(d.lstate as string)) &&
		(!fleetState.look || d.look !== undefined) &&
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
	const opened = (k: string | undefined) => fleetState.all || fleetState.open.includes(k as string);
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
		fleetState.look ||
		fleetState.range !== 'any' ||
		fleetState.repo !== '' ||
		fleetState.feature !== '' ||
		fleetState.base !== '' ||
		fleetState.sweep !== '';
	for (const b of document.querySelectorAll<HTMLElement>('button[data-fclear]'))
		b.hidden = !filtered;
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
		on(b, fleetState.states.includes(b.dataset.fchip as string));
	for (const b of document.querySelectorAll<HTMLElement>('button[data-fall]'))
		on(b, fleetState.all);
	for (const b of document.querySelectorAll<HTMLElement>('button[data-flook]'))
		on(b, fleetState.look);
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
// a press on Stop, Give the Go or Take over: the page posts it to its own server, which asks the run to stop the Build or puts the Signal on in the person's name, and the line says how it went
async function fleetAct(button: HTMLElement) {
	const tr = button.closest('tr');
	const action = button.dataset.faction as string;
	if (!tr || !FLEET_DONE[action]) return;
	const key = fleetRowKey(tr);
	for (const b of tr.querySelectorAll('button[data-faction]'))
		(b as HTMLButtonElement).disabled = true;
	fleetResults[key] = { ok: true, text: 'Working' };
	showFleetResults();
	let result: { ok: boolean; text: string };
	try {
		const res = await fetch(
			ACTION_PATH + action + '?feature=' + encodeURIComponent(button.dataset.ftarget as string),
			{ method: 'POST' }
		);
		let said = '';
		try {
			said = ((await res.json()) as { why?: string }).why || '';
		} catch {}
		result = res.ok
			? { ok: true, text: FLEET_DONE[action] }
			: {
					ok: false,
					text:
						String(FLEET_FAILED[action]) +
						': ' +
						(said || 'the page answered ' + String(res.status))
				};
	} catch {
		result = { ok: false, text: String(FLEET_FAILED[action]) + ': the page did not answer' };
	}
	fleetResults[key] = result;
	// only this line's: another line's press may still be in flight
	for (const b of tr.querySelectorAll('button[data-faction]'))
		(b as HTMLButtonElement).disabled = false;
	showFleetResults();
}
// a press on one of the chips, a Feature's open button, the switch that opens them all, or an action; true when it was one
function fleetClick(t: Element | null): boolean {
	const act = t && t.closest<HTMLElement>('[data-faction]');
	const tr = act && act.closest('tr');
	const key = tr ? fleetRowKey(tr) : null;
	const action = act ? act.dataset.faction : null;
	const confirmed = fleetArmed !== null && fleetArmed.key === key && fleetArmed.action === action;
	if (fleetArmed !== null) {
		fleetArmed = null;
		showArmed();
	}
	if (act) {
		if (FLEET_ASK[action as string] && !confirmed) {
			fleetArmed = { key, action };
			showArmed();
		} else void fleetAct(act);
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
		const s = chip.dataset.fchip as string;
		fleetState = {
			...fleetState,
			states: fleetState.states.includes(s)
				? fleetState.states.filter((x) => x !== s)
				: [...fleetState.states, s]
		};
	} else if (opener) {
		const k = opener.dataset.fopen as string;
		// closing one Feature while every one is open leaves the others open
		const open = fleetState.all
			? Array.from(document.querySelectorAll<HTMLElement>('tr[data-fline]'))
					.map((l) => l.dataset.fline as string)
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
	const target = e.target as Element | null;
	const menu =
		target && target.closest ? target.closest<HTMLSelectElement>('[data-ffilter]') : null;
	if (!menu) return;
	if (menu.dataset.ffilter === 'range') {
		fleetState = {
			...fleetState,
			range: Object.hasOwn(FLEET_RANGES, menu.value) ? menu.value : 'any'
		};
	} else if (FLEET_MENUS.includes(menu.dataset.ffilter as string)) {
		fleetState = { ...fleetState, [menu.dataset.ffilter as FleetMenu]: menu.value };
	} else return;
	saveFleet();
	applyFleet();
}
