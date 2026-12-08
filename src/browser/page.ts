const panels = document.getElementById('panels') as HTMLElement;
const live = document.getElementById('live') as HTMLElement;
// below the reflow threshold the whole page scrolls, so the region has nothing to scroll and leaves the tab order
const scroller = document.getElementById('scroll') as HTMLElement;
const flow = matchMedia('(max-height: 480px), (max-width: 400px)');
const place = () => {
	scroller.tabIndex = flow.matches ? -1 : 0;
};
place();
flow.addEventListener('change', place);
const MAIN = '<!' + '--main-->';
// the Table's sort, state filter and outcome filter, kept in local storage and applied again after each event
let tableState: { sort: string | null; dir: number; states: string[]; outcome: string } = {
	sort: null,
	dir: 1,
	states: [],
	outcome: 'any'
};
try {
	const kept = JSON.parse(localStorage.getItem('nightjar-table') as string) as {
		sort?: string | null;
		dir?: number;
		states?: unknown;
		outcome?: string;
	} | null;
	if (kept && Array.isArray(kept.states))
		tableState = {
			sort: kept.sort ?? null,
			dir: kept.dir === -1 ? -1 : 1,
			states: kept.states as string[],
			outcome: OUTCOMES.includes(kept.outcome as string) ? (kept.outcome as string) : 'any'
		};
} catch {}
function saveTable() {
	try {
		localStorage.setItem('nightjar-table', JSON.stringify(tableState));
	} catch {}
}
function rowKey(row: HTMLElement, key: string, now: number): number | string | null {
	const d = row.dataset;
	if (key === 'time') {
		if (d.since) return now - Date.parse(d.since);
		return d.time === '' || d.time === undefined ? null : Number(d.time);
	}
	if (key === 'cost') return d.cost === '' || d.cost === undefined ? null : Number(d.cost);
	if (key === 'progress')
		return d.progress === '' || d.progress === undefined ? null : Number(d.progress);
	return d[key] ?? '';
}
// default: what needs the person first, then Queue order; a header sorts by its column, rows without a value last
function compareRows(
	a: HTMLElement,
	b: HTMLElement,
	sort: string | null,
	dir: number,
	now: number
): number {
	const by = (x: number | string | null, y: number | string | null) => {
		if (x === y) return 0;
		if (x === null) return 1;
		if (y === null) return -1;
		return typeof x === 'number'
			? x - (y as number)
			: x.localeCompare(String(y), undefined, { numeric: true });
	};
	if (sort !== null) {
		const c = by(rowKey(a, sort, now), rowKey(b, sort, now));
		if (c !== 0) return c * dir;
	}
	return (
		Number(a.dataset.rank) - Number(b.dataset.rank) ||
		Number(a.dataset.order) - Number(b.dataset.order)
	);
}
// the page's own markup carries these; a stand-in element without them is left alone
const attr = (el: Element | null | undefined, name: string, value: string) =>
	el && el.setAttribute && el.setAttribute(name, value);
// whether a row's Feature ended as the outcome says: completed is a draft pull request opened, so the row stands in Pull request or Merged
function outcomeOf(row: HTMLElement, outcome: string) {
	const d = row.dataset;
	if (outcome === 'completed') return (d.state === 'pull' || d.state === 'merged') && !d.failed;
	if (outcome === 'failed') return !!d.failed;
	if (outcome === 'waiting') return d.state === 'waiting';
	return true;
}
function applyTable() {
	const now = Date.now();
	const rows = Array.from(document.querySelectorAll<HTMLElement>('tr[data-state]'));
	const parent = rows[0] && rows[0].parentNode;
	rows.sort((a, b) => compareRows(a, b, tableState.sort, tableState.dir, now));
	let shown = 0;
	for (const row of rows) {
		row.hidden =
			(tableState.states.length > 0 && !tableState.states.includes(row.dataset.state as string)) ||
			!outcomeOf(row, tableState.outcome);
		if (!row.hidden) shown += 1;
		if (parent) parent.appendChild(row);
	}
	const filtered = tableState.states.length > 0 || tableState.outcome !== 'any';
	for (const n of document.querySelectorAll('[data-shown]'))
		n.textContent = filtered
			? 'Showing ' + String(shown) + ' of ' + String(rows.length) + ' Features'
			: '';
	for (const b of document.querySelectorAll<HTMLElement>('button[data-pick]')) {
		b.dataset.on = String(b.dataset.pick === tableState.outcome);
		attr(b, 'aria-pressed', b.dataset.on);
	}
	for (const b of document.querySelectorAll<HTMLElement>('button[data-sort]')) {
		b.dataset.on = String(b.dataset.sort === tableState.sort);
		b.dataset.dir =
			b.dataset.sort === tableState.sort ? (tableState.dir === 1 ? 'asc' : 'desc') : '';
		attr(
			b.parentNode as Element | null,
			'aria-sort',
			b.dataset.dir === 'asc' ? 'ascending' : b.dataset.dir === 'desc' ? 'descending' : 'none'
		);
	}
	for (const b of document.querySelectorAll<HTMLElement>('button[data-chip]')) {
		b.dataset.on = String(tableState.states.includes(b.dataset.chip as string));
		attr(b, 'aria-pressed', b.dataset.on);
	}
}
// the "what to do" panels the person opened, kept across each swap of the panels
const helpOpen = new Set<string>();
function applyHelp() {
	for (const b of document.querySelectorAll<HTMLElement>('button[data-help]')) {
		if (!b.dataset || !b.dataset.help) continue;
		const open = helpOpen.has(b.dataset.help);
		attr(b, 'aria-expanded', String(open));
		const panel = document.getElementById(b.dataset.panel || 'help-' + b.dataset.help);
		if (panel) panel.hidden = !open;
	}
}
// the Mats the person folded or unfolded, kept in local storage (every read and write wrapped, so the page works without it); a Mat nobody chose for starts as the server drew it
const folds: Record<string, boolean> = {};
try {
	const kept = JSON.parse(localStorage.getItem('nightjar-folds') as string) as Record<
		string,
		unknown
	> | null;
	if (kept && typeof kept === 'object' && !Array.isArray(kept))
		for (const k of Object.keys(kept)) {
			const v = kept[k];
			if (typeof v === 'boolean') folds[k] = v;
		}
} catch {}
const folded = (state: string) => (state in folds ? folds[state] : state === STARTS_FOLDED);
function saveFolds() {
	try {
		localStorage.setItem('nightjar-folds', JSON.stringify(folds));
	} catch {}
}
function applyFolds() {
	for (const b of document.querySelectorAll<HTMLElement>('button[data-mat]')) {
		if (!b.dataset || !b.dataset.mat) continue;
		const on = folded(b.dataset.mat);
		attr(b, 'aria-expanded', String(!on));
		const mat = b.closest ? b.closest<HTMLElement>('.mat') : null;
		if (mat && mat.dataset) mat.dataset.folded = String(on);
	}
}
function copied(button: HTMLElement) {
	const was = button.textContent;
	button.textContent = 'copied';
	setTimeout(() => {
		button.textContent = was;
	}, 1500);
}
// the Measures tab's window, kept on the panels element as the view is, so a swap of its content keeps it, and in the URL (#measures/90), so a period can be bookmarked; 30 days until one is picked. The bar's Measures link carries it too, so leaving the tab and coming back keeps it.
function applyWindow() {
	const w = panels.dataset.window || DEFAULT_WINDOW;
	for (const b of document.querySelectorAll<HTMLElement>('button[data-window]'))
		attr(b, 'aria-pressed', String(b.dataset.window === w));
	for (const a of document.querySelectorAll<HTMLElement>('#views [data-view]'))
		if (a.dataset && a.dataset.view === 'measures')
			attr(a, 'href', w === DEFAULT_WINDOW ? '#measures' : '#measures/' + w);
}
// on a wide window only the content scrolls, so move that alone, never the page with its bar; on a narrow one the page scrolls
function bringIntoView(el: Element) {
	const box = document.getElementById('scroll');
	if (
		box &&
		box.scrollHeight > box.clientHeight &&
		box.getBoundingClientRect &&
		el.getBoundingClientRect
	)
		box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 12;
	else if (el.scrollIntoView) el.scrollIntoView({ block: 'start' });
}
// a window's Lost or reworked rows, and its Open all button's words in step with them: Close all once every row is open
const lostRows = (days: string | undefined) =>
	Array.from(
		document.querySelectorAll<HTMLDetailsElement>(
			'.mwin[data-window="' + String(days) + '"] details.lost'
		)
	);
function applyOpenAll() {
	for (const b of document.querySelectorAll<HTMLElement>('button[data-openall]')) {
		const rows = lostRows(b.dataset.openall);
		const words = rows.length > 0 && rows.every((d) => d.open) ? 'Close all' : 'Open all';
		if (b.textContent !== words) b.textContent = words;
	}
}
// a fold opened or closed by hand, by Open all or by a jump; toggle does not bubble, so it is heard on the way down
if (panels.addEventListener) panels.addEventListener('toggle', applyOpenAll, true);
// a period picked, by its button or its key: shown, and the URL follows it in place, so Back still returns to the view before, not to each period
function pickWindow(w: string) {
	panels.dataset.window = w;
	applyWindow();
	// its bars drawn from nothing, so the eye reads the new period's money as new; taken off first so a second pick draws it again, and gone with the next live swap, which redraws none
	const win = document.querySelector<HTMLElement>('.mwin[data-window="' + w + '"]');
	if (win) {
		win.removeAttribute('data-drawn');
		// reading its box makes the browser lay it out, so the animation starts again
		win.getBoundingClientRect();
		win.setAttribute('data-drawn', '');
	}
	const url = '#measures/' + w;
	try {
		if (typeof history === 'object' && history.replaceState) history.replaceState(null, '', url);
		else location.hash = url;
	} catch {}
}
// on the Measures view, a period's first digit picks it (7, 3, 9), as its button does; never while typing, with a modifier held, or before there is a period to pick
const WINDOW_KEYS: Readonly<Record<string, string | undefined>> = Object.fromEntries(
	WINDOWS.map((w) => [w.charAt(0), w])
);
if (typeof addEventListener === 'function')
	addEventListener('keydown', (e: KeyboardEvent) => {
		const w = WINDOW_KEYS[e.key];
		if (!w || panels.dataset.view !== 'measures' || e.ctrlKey || e.metaKey || e.altKey || e.repeat)
			return;
		// a stand-in target may have no closest, as the page's own elements all do
		const target = e.target as Partial<HTMLElement> | null;
		const t = target && target.closest ? (target as HTMLElement) : null;
		if (
			t &&
			(t.closest('input, textarea, select, [contenteditable], dialog') || t.isContentEditable)
		)
			return;
		if (!document.querySelectorAll('button[data-window]').length) return;
		if (e.preventDefault) e.preventDefault();
		pickWindow(w);
	});
panels.onclick = (e: MouseEvent) => {
	const target = e.target as Partial<Element> | null;
	const t = target && target.closest ? (target as Element) : null;
	if (fleetClick(t)) return;
	const win = t && t.closest<HTMLElement>('button[data-window]');
	if (win) {
		pickWindow(win.dataset.window as string);
		return;
	}
	// a row the Measures' Change first names: opened, brought into view and lit for a moment, the URL left on its view
	const jump = t && t.closest<HTMLElement>('a[data-lost]');
	if (jump) {
		const row = document.getElementById
			? (document.getElementById(jump.dataset.lost as string) as HTMLDetailsElement | null)
			: null;
		if (!row) return;
		if (e.preventDefault) e.preventDefault();
		row.open = true;
		bringIntoView(row);
		const summary = row.querySelector('summary');
		if (summary && summary.focus) summary.focus({ preventScroll: true });
		// taken off and put back, so a second jump lights it again
		if (summary && summary.setAttribute) {
			summary.removeAttribute('data-flash');
			// eslint-disable-next-line @typescript-eslint/no-meaningless-void-operator -- reading it restarts the flash's animation
			void summary.offsetWidth;
			summary.setAttribute('data-flash', '');
		}
		applyOpenAll();
		return;
	}
	// a link to another section of the same view, such as Lost or reworked's to the Retros: brought into view and focused, the URL left on its view
	const to = t && t.closest<HTMLElement>('a[data-to]');
	if (to) {
		const id = to.dataset.to;
		const section = id && document.getElementById ? document.getElementById(id) : null;
		if (!section) return;
		if (e.preventDefault) e.preventDefault();
		bringIntoView(section);
		if (section.focus) section.focus({ preventScroll: true });
		return;
	}
	// the way back from a row Change first opened: to the link that named it, the URL left as it is
	const back = t && t.closest<HTMLElement>('a[data-back]');
	if (back) {
		const link = Array.from(document.querySelectorAll<HTMLElement>('a[data-lost]')).find(
			(a) => a.dataset.lost === back.dataset.back
		);
		if (!link) return;
		if (e.preventDefault) e.preventDefault();
		bringIntoView((link.closest && link.closest('.first')) || link);
		if (link.focus) link.focus({ preventScroll: true });
		return;
	}
	// every Lost or reworked row of a window opened, or once all are open, closed
	const all = t && t.closest<HTMLElement>('button[data-openall]');
	if (all) {
		const rows = lostRows(all.dataset.openall);
		const open = rows.some((d) => !d.open);
		for (const d of rows) d.open = open;
		applyOpenAll();
		return;
	}
	const sorter = t && t.closest<HTMLElement>('[data-sort]');
	const chip = t && t.closest<HTMLElement>('[data-chip]');
	const pick = t && t.closest<HTMLElement>('[data-pick]');
	const go = t && t.closest<HTMLElement>('[data-goto]');
	const help = t && t.closest<HTMLElement>('[data-help]');
	const copy = t && t.closest<HTMLElement>('[data-copy]');
	const fold = t && t.closest<HTMLElement>('button[data-mat]');
	if (fold) {
		const state = fold.dataset.mat as string;
		folds[state] = !folded(state);
		saveFolds();
		applyFolds();
		return;
	}
	if (help) {
		const id = help.dataset.help as string;
		if (helpOpen.has(id)) helpOpen.delete(id);
		else helpOpen.add(id);
		applyHelp();
		return;
	}
	if (copy) {
		try {
			void navigator.clipboard.writeText(copy.dataset.copy as string).then(() => copied(copy));
		} catch {}
		return;
	}
	if (go) {
		// a count on the Overview: the Table, filtered to it, with focus on the filter so a keyboard follows
		if (e.preventDefault) e.preventDefault();
		tableState = { ...tableState, outcome: go.dataset.goto as string };
		saveTable();
		showView('table');
		applyTable();
		const on = Array.from(document.querySelectorAll<HTMLElement>('button[data-pick]')).find(
			(b) => b.dataset.pick === go.dataset.goto
		);
		if (on && on.focus) on.focus();
		return;
	}
	if (sorter) {
		const key = sorter.dataset.sort as string;
		tableState = { ...tableState, sort: key, dir: tableState.sort === key ? -tableState.dir : 1 };
	} else if (pick) {
		tableState = { ...tableState, outcome: pick.dataset.pick as string };
	} else if (chip) {
		const s = chip.dataset.chip as string;
		tableState = {
			...tableState,
			states: tableState.states.includes(s)
				? tableState.states.filter((x) => x !== s)
				: [...tableState.states, s]
		};
	} else return;
	saveTable();
	applyTable();
};
panels.onchange = fleetChange;
// Each view has its own URL, its name after the #: the bar's links set it, Back and Forward move between them, and a bare URL opens the first view. The Measures add their period after a slash (#measures/7, #measures/90; #measures alone is 30 days). The choice lives on the panels element, so a refresh of its content keeps it.
// a view and, on the Measures, its period
type Route = { view: string; window: string | null };
function routeOfUrl(): Route | null {
	try {
		const [view = '', period] = decodeURIComponent(location.hash.slice(1)).split('/');
		if (!VIEWS.includes(view)) return null;
		return {
			view,
			window:
				view === 'measures'
					? WINDOWS.includes(period as string)
						? (period as string)
						: DEFAULT_WINDOW
					: null
		};
	} catch {
		return null;
	}
}
function follow(route: Route) {
	show(route.view);
	if (route.window === null) return;
	panels.dataset.window = route.window;
	applyWindow();
}
function show(view: string) {
	panels.dataset.view = view;
	for (const b of document.querySelectorAll<HTMLElement>('#views [data-view]')) {
		if (!b.dataset) continue;
		b.dataset.on = String(b.dataset.view === view);
		if (b.dataset.on === 'true') {
			attr(b, 'aria-current', 'page');
			// the scrolling region is named for the view it holds, as its link in the bar names it
			if (b.textContent) attr(scroller, 'aria-label', b.textContent);
		} else if (b.removeAttribute) b.removeAttribute('aria-current');
	}
}
// a view the page itself moves to, as a count on the Overview moves to the Table: its URL too, so Back returns
function showView(view: string) {
	show(view);
	try {
		if (location.hash !== '#' + view) location.hash = view;
	} catch {}
}
follow(routeOfUrl() ?? { view: FIRST_VIEW, window: null });
// a link to another part of the page (the skip link) leaves the view as it is
if (typeof addEventListener === 'function')
	addEventListener('hashchange', () => {
		const route = routeOfUrl();
		if (route !== null) follow(route);
	});
// inner scrollers a swap would reset, matched by position
const SCROLLERS = ['.detail', '.scroll', 'pre'];
// the status region speaks only of a Feature that moved into Waiting on you, and of no other move
let seen: (string | undefined)[] | null = null;
function announce() {
	const rows = Array.from(document.querySelectorAll<HTMLElement>('tr[data-state="waiting"]'));
	const ids = rows.map((r) => r.dataset.id);
	const moved =
		seen === null
			? []
			: rows.filter((r) => !(seen as (string | undefined)[]).includes(r.dataset.id));
	if (moved.length) {
		const names = moved.map((r) =>
			[r.dataset.id ? idText(r.dataset.id) : '', r.dataset.title || ''].filter(Boolean).join(' ')
		);
		const said = names.join(', ') + ' moved to Waiting on you';
		// clear first so an identical message is read again
		live.textContent = '';
		requestAnimationFrame(() => {
			live.textContent = said;
		});
	}
	seen = ids;
}
function tick() {
	const now = Date.now();
	for (const t of document.querySelectorAll<HTMLElement>('time[data-since]'))
		t.textContent = elapsed(now - Date.parse(t.dataset.since as string));
	for (const t of document.querySelectorAll<HTMLElement>('time[data-until]'))
		t.textContent = countdown(Date.parse(t.dataset.until as string) - now);
}
new EventSource('/events').onmessage = (e: MessageEvent<string>) => {
	// a swap that changes the focused sort header, chip, Open all, Fleet switch, help, copy or Feature button, fold or link loses its focus; put focus back on its twin
	const was = document.activeElement as HTMLElement | null;
	const data: DOMStringMap = (was && was.dataset) || {};
	// a Fleet switch carries its data attribute with no value, so presence alone names it
	const key =
		[
			'sort',
			'chip',
			'pick',
			'window',
			'openall',
			'fchip',
			'fopen',
			'ffilter',
			'faction',
			'help',
			'copy',
			'feature',
			'fold',
			'mat'
		].find((k) => data[k]) ||
		['fall', 'fneed'].find((k) => data[k] !== undefined) ||
		(was && was.tagName === 'A' && was.getAttribute('href') ? 'href' : null);
	const value = key && (key === 'href' ? (was as HTMLElement).getAttribute('href') : data[key]);
	// links can share an href, so remember which of them had focus
	const pool = () =>
		Array.from(
			document.querySelectorAll<HTMLElement>(
				key === 'href' ? 'a[href]' : '[data-' + String(key) + ']'
			)
		).filter((n) => (key === 'href' ? n.getAttribute('href') : n.dataset[key as string]) === value);
	const nth = key ? Math.max(0, pool().indexOf(was as HTMLElement)) : 0;
	const kept: [string, number, number, number][] = [];
	for (const sel of SCROLLERS) {
		document
			.querySelectorAll(sel)
			.forEach((n, i) => kept.push([sel, i, n.scrollTop, n.scrollLeft]));
	}
	// the folds the person opened, by key, open again after the swap
	const foldOf = (d: HTMLElement) => (d.dataset && d.dataset.key) || null;
	const opened = Array.from(document.querySelectorAll<HTMLElement>('details[open][data-key]'))
		.map(foldOf)
		.filter(Boolean);
	const before = typeof glanceBefore === 'function' ? glanceBefore() : null;
	const [top = '', main = ''] = (JSON.parse(e.data) as string).split(MAIN);
	swapIn(document.getElementById('top') as HTMLElement, top);
	swapIn(panels, main);
	for (const d of document.querySelectorAll<HTMLDetailsElement>('details[data-key]'))
		if (opened.includes(foldOf(d))) d.open = true;
	// the open drawer shows its Feature as this event drew it (the panel script defines this)
	if (typeof refreshDrawer === 'function') refreshDrawer();
	for (const [sel, i, top, left] of kept) {
		const n = document.querySelectorAll(sel)[i];
		if (n) {
			n.scrollTop = top;
			n.scrollLeft = left;
		}
	}
	if (key) {
		const found = pool();
		const back = found[nth] || found[0];
		if (back) back.focus();
	}
	applyTable();
	applyFleet();
	applyWindow();
	applyOpenAll();
	announce();
	applyHelp();
	applyFolds();
	tick();
	// the glance script, when the page has it, marks what this event moved
	if (typeof glanceAfter === 'function') glanceAfter(before);
};
applyTable();
applyFleet();
applyWindow();
announce();
applyFolds();
tick();
setInterval(tick, 1000);
