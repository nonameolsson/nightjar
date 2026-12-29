// a page without the element gets a detached stand-in, so the rest of the script still runs
const panels = document.getElementById('panels') ?? document.createElement('div');
const live = document.getElementById('live');
// below the reflow threshold the whole page scrolls, so the region has nothing to scroll and leaves the tab order
const scroller = document.getElementById('scroll');
const flow = matchMedia('(max-height: 480px), (max-width: 400px)');
const place = () => {
	if (scroller) scroller.tabIndex = flow.matches ? -1 : 0;
};
place();
flow.addEventListener('change', place);
const MAIN = '<!' + '--main-->';
const SIDE = '<!' + '--side-->';
// the sidebar's counts: an event carries each as a slot (`data-count`), and only what is inside a slot changes, so the entry, its focus and the entry marked current stay as they are
function swapCounts(markup: string) {
	if (markup.trim() === '') return;
	const drawn = document.createElement('template');
	drawn.innerHTML = markup;
	for (const next of drawn.content.querySelectorAll<HTMLElement>('[data-count]')) {
		const key = next.dataset.count;
		if (key === undefined) continue;
		for (const slot of document.querySelectorAll<HTMLElement>('[data-count]'))
			if (slot.dataset.count === key && slot.innerHTML !== next.innerHTML)
				slot.innerHTML = next.innerHTML;
		// a repo's count is in its option of the select too (a compact bar has no room for the slot), which says it in words
		for (const option of document.querySelectorAll<HTMLOptionElement>('option[data-side-opt]'))
			if (option.dataset.sideOpt === key)
				option.textContent =
					(option.textContent ?? '').split(' (', 1).join('') +
					(Number(next.dataset.look) > 0 ? ' (' + String(next.dataset.look) + ' to look at)' : '');
	}
}
// whether the Board's Mats run on past the right or left edge, which fades them on that side, so a Mat out of view shows as more to scroll to; read again on a scroll, a resize, a view shown and a live swap
function boardEdge() {
	for (const row of document.querySelectorAll('.mats')) {
		if (!row.classList) continue;
		row.classList.toggle('less', row.scrollLeft > 1);
		row.classList.toggle('more', row.scrollWidth - 1 > row.scrollLeft + row.clientWidth);
	}
}
if (document.addEventListener) {
	document.addEventListener('scroll', boardEdge, true);
	window.addEventListener('resize', boardEdge);
}
// a choice in the sidebar's repo select opens that repo's Fleet, as its link does; "All repos" opens it with no repo
if (document.addEventListener)
	document.addEventListener('change', (e) => {
		const menu = e.target;
		if (menu instanceof HTMLSelectElement && menu.dataset.sideRepos !== undefined)
			location.href = '/?repo=' + encodeURIComponent(menu.value) + '#fleet';
	});
// a view's name: the words that lead its link, before the slot of a count it may hold
const nameOf = (link: HTMLElement) => (link.firstChild ?? link).textContent ?? '';
// the Table's sort, state filter and outcome filter, kept in local storage and applied again after each event
// `folded`: the Standings whose rows the person folded away under their head
let tableState: {
	sort: string | null;
	dir: number;
	states: string[];
	outcome: string;
	folded: string[];
} = {
	sort: null,
	dir: 1,
	states: [],
	outcome: 'any',
	folded: []
};
try {
	const raw = localStorage.getItem('nightjar-table');
	const kept: unknown = raw === null ? null : JSON.parse(raw);
	if (typeof kept === 'object' && kept !== null && 'states' in kept && Array.isArray(kept.states)) {
		const outcome = 'outcome' in kept ? kept.outcome : undefined;
		tableState = {
			// the Table had a State column once; its Standings now head their own rows
			sort:
				'sort' in kept && typeof kept.sort === 'string' && kept.sort !== 'state' ? kept.sort : null,
			dir: 'dir' in kept && kept.dir === -1 ? -1 : 1,
			states: kept.states.filter((s): s is string => typeof s === 'string'),
			outcome: typeof outcome === 'string' && OUTCOMES.includes(outcome) ? outcome : 'any',
			folded:
				'folded' in kept && Array.isArray(kept.folded)
					? kept.folded.filter((s): s is string => typeof s === 'string')
					: []
		};
	}
} catch {}
// whether the Table's filters are unfolded on a phone, for this visit
let filtersOpen = false;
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
			? x - Number(y)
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
// whether a row's Feature ended as the outcome says. The outcomes are Build words, so a row that names its latest Build (`data-lstate`, the state its Last Build cell says) is held to that word: the filter never hides a row whose Last Build reads Handed back, nor shows one that reads Failed under Handed back. A row with no Build to name (a Feature of another repo) falls back to its Standing: Draft opened is a draft pull request opened, so the row stands in Pull request or Merged.
function outcomeOf(row: HTMLElement, outcome: string) {
	const d = row.dataset;
	if (outcome === 'any') return true;
	// the outcome's key is the Build state's own name
	if (d.lstate !== undefined) return d.lstate === outcome;
	if (outcome === 'draftOpened') return (d.state === 'pull' || d.state === 'merged') && !d.failed;
	if (outcome === 'failed') return !!d.failed;
	if (outcome === 'handedBack') return d.state === 'waiting' || d.yours === 'true';
	return true;
}
function applyTable() {
	const now = Date.now();
	const rows = Array.from(document.querySelectorAll<HTMLElement>('tr[data-state]'));
	const parent = rows[0] && rows[0].parentNode;
	rows.sort((a, b) => compareRows(a, b, tableState.sort, tableState.dir, now));
	// each Standing's head row goes before its rows while the Table keeps its own order, with the count shown; a column's sort mixes the Standings, so the heads hide
	const heads = new Map<string, HTMLElement>();
	for (const h of document.querySelectorAll<HTMLElement>('tr[data-group]'))
		if (h.dataset.group !== undefined) heads.set(h.dataset.group, h);
	const counts = new Map<string, number>();
	let shown = 0;
	let last: string | undefined;
	for (const row of rows) {
		row.hidden =
			(tableState.states.length > 0 &&
				(row.dataset.state === undefined || !tableState.states.includes(row.dataset.state))) ||
			!outcomeOf(row, tableState.outcome);
		const state = row.dataset.state ?? '';
		if (!row.hidden) {
			shown += 1;
			counts.set(state, (counts.get(state) ?? 0) + 1);
		}
		// a folded Standing keeps its count on its head; its rows hide only while the heads show
		if (tableState.sort === null && tableState.folded.includes(state)) row.hidden = true;
		const head = heads.get(state);
		if (parent && head && tableState.sort === null && state !== last) parent.appendChild(head);
		last = state;
		if (parent) parent.appendChild(row);
	}
	let lead = true;
	for (const head of document.querySelectorAll<HTMLElement>('tr[data-group]')) {
		const n = counts.get(head.dataset.group ?? '') ?? 0;
		head.hidden = tableState.sort !== null || n === 0;
		// the first head shown has no gap above it
		attr(head, 'data-lead', String(lead && !head.hidden));
		if (!head.hidden) lead = false;
		const count = 'querySelector' in head ? head.querySelector('[data-group-count]') : null;
		if (count) count.textContent = String(n);
		const on = tableState.folded.includes(head.dataset.group ?? '');
		attr(head, 'data-folded', String(on));
		const fold = 'querySelector' in head ? head.querySelector('[data-gfold]') : null;
		attr(fold, 'aria-expanded', String(!on));
	}
	const on = tableState.states.length + (tableState.outcome === 'any' ? 0 : 1);
	const filtered = on > 0;
	for (const n of document.querySelectorAll('[data-shown]'))
		n.textContent = filtered
			? 'Showing ' + String(shown) + ' of ' + String(rows.length) + ' Features'
			: '';
	// a filter that matches nothing says so and offers the way back
	for (const n of document.querySelectorAll<HTMLElement>('[data-none]'))
		n.hidden = !(filtered && shown === 0 && rows.length > 0);
	// on a phone the filters fold behind one button, which says how many are on
	for (const n of document.querySelectorAll('[data-fon]'))
		n.textContent = on === 0 ? 'none on' : String(on) + ' on';
	for (const b of document.querySelectorAll('button[data-ffold]'))
		attr(b, 'aria-expanded', String(filtersOpen));
	for (const f of document.querySelectorAll('[data-filters]'))
		attr(f, 'data-open', String(filtersOpen));
	for (const b of document.querySelectorAll<HTMLElement>('button[data-pick]')) {
		b.dataset.on = String(b.dataset.pick === tableState.outcome);
		attr(b, 'aria-pressed', b.dataset.on);
	}
	for (const b of document.querySelectorAll<HTMLElement>('button[data-sort]')) {
		b.dataset.on = String(b.dataset.sort === tableState.sort);
		b.dataset.dir =
			b.dataset.sort === tableState.sort ? (tableState.dir === 1 ? 'asc' : 'desc') : '';
		attr(
			b.parentNode instanceof Element ? b.parentNode : null,
			'aria-sort',
			b.dataset.dir === 'asc' ? 'ascending' : b.dataset.dir === 'desc' ? 'descending' : 'none'
		);
	}
	for (const b of document.querySelectorAll<HTMLElement>('button[data-chip]')) {
		const chip = b.dataset.chip;
		b.dataset.on = String(chip !== undefined && tableState.states.includes(chip));
		attr(b, 'aria-pressed', b.dataset.on);
	}
}
// the rows of one Standing, as the Table shows them now
const groupRows = (state: string) =>
	Array.from(document.querySelectorAll<HTMLElement>('tr[data-state]')).filter(
		(r) => r.dataset.state === state && !r.hidden
	);
const stillMotion = () => {
	try {
		return matchMedia('(prefers-reduced-motion: reduce)').matches;
	} catch {
		return true;
	}
};
// fold a Standing's rows away under its head, or back: rows leave by fading up, then hide; rows that come back fade down into place, one just after another
function foldGroup(state: string) {
	const folding = !tableState.folded.includes(state);
	const commit = () => {
		tableState = {
			...tableState,
			folded: folding ? [...tableState.folded, state] : tableState.folded.filter((s) => s !== state)
		};
		saveTable();
		applyTable();
	};
	if (stillMotion()) {
		commit();
		return;
	}
	if (folding) {
		const leaving = groupRows(state);
		leaving.forEach((r) => attr(r, 'data-motion', 'out'));
		setTimeout(() => {
			leaving.forEach((r) => r.removeAttribute && r.removeAttribute('data-motion'));
			commit();
		}, 140);
		return;
	}
	commit();
	groupRows(state).forEach((r, i) => {
		if (r.style) r.style.setProperty('--i', String(Math.min(i, 12)));
		attr(r, 'data-motion', 'in');
		setTimeout(
			() => r.removeAttribute && r.removeAttribute('data-motion'),
			260 + Math.min(i, 12) * 16
		);
	});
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
	const raw = localStorage.getItem('nightjar-folds');
	const kept: unknown = raw === null ? null : JSON.parse(raw);
	if (kept && typeof kept === 'object' && !Array.isArray(kept))
		for (const [k, v] of Object.entries(kept)) if (typeof v === 'boolean') folds[k] = v;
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
// motion is for a person who has not asked for less of it
const stillPlease = () =>
	typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// A Mat folded or unfolded by hand moves, rather than jumps (FLIP, on the Mats themselves and nothing else): the layout is drawn at once, then each Mat slides from where it stood, and one that grew is uncovered from its old size, so its cards are never stretched, cut short against a box of another size, or drawn twice. The Mat that changed fades its new content in. Only transform, clip-path and opacity move, on six elements at most, and a second press takes over from where the first had got to. Under reduced motion the fold is drawn at once.
const FOLD_MS = 260;
function foldInPlace(state: string) {
	// a page with no Mats in view, or no layout to measure, folds at once
	const box = 'querySelector' in document ? document.querySelector('.mats') : null;
	if (!box || stillPlease() || typeof box.getBoundingClientRect !== 'function') {
		applyFolds();
		return;
	}
	const mats = Array.from(document.querySelectorAll<HTMLElement>('.mat[data-state]'));
	// a press during a fold measures where the Mats truly stand, not where the last one had them
	for (const m of mats)
		for (const a of m.getAnimations ? m.getAnimations({ subtree: true }) : [])
			if (a.id === 'fold') a.cancel();
	const at = (m: HTMLElement) => {
		const o = box.getBoundingClientRect();
		const r = m.getBoundingClientRect();
		return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
	};
	const before = new Map(mats.map((m) => [m, at(m)] as const));
	applyFolds();
	const ease = 'cubic-bezier(0.2, 0, 0, 1)';
	for (const m of mats) {
		const was = before.get(m);
		if (!was || !m.getClientRects().length) continue;
		const is = at(m);
		const dx = was.x - is.x;
		const dy = was.y - is.y;
		const right = Math.max(0, is.w - was.w);
		const bottom = Math.max(0, is.h - was.h);
		if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && right < 1 && bottom < 1) continue;
		const px = (n: number) => String(Math.round(n)) + 'px';
		m.animate(
			[
				{
					transform: 'translate(' + px(dx) + ', ' + px(dy) + ')',
					clipPath: 'inset(0 ' + px(right) + ' ' + px(bottom) + ' 0 round 10px)'
				},
				{ transform: 'none', clipPath: 'inset(0 0 0 0 round 10px)' }
			],
			{ duration: FOLD_MS, easing: ease, id: 'fold' }
		);
	}
	// what the pressed Mat now shows, its cards or its rail, fades in as it opens
	const pressed = mats.find((m) => m.dataset.state === state);
	const shows = pressed && pressed.querySelector(folded(state) ? '.tab' : '.lines');
	if (shows)
		shows.animate([{ opacity: 0 }, { opacity: 1 }], {
			duration: 200,
			delay: 40,
			easing: 'ease-out',
			fill: 'backwards',
			id: 'fold'
		});
}
function copied(button: HTMLElement) {
	const was = button.textContent;
	button.textContent = 'copied';
	setTimeout(() => {
		button.textContent = was;
	}, 1500);
}
// the Measures tab's window, kept on the panels element as the view is, so a swap of its content keeps it, and in the URL (#measures/90), so a period can be bookmarked; 30 days until one is picked. A change to the setup picked in its Since switch is kept the same way (#measures/30/1764752400000). The sidebar's Measures link carries both, so leaving the tab and coming back keeps them.
function measuresHash(w: string) {
	const change = panels.dataset.change;
	if (change) return '#measures/' + w + '/' + change;
	return w === DEFAULT_WINDOW ? '#measures' : '#measures/' + w;
}
// the period to show: the one picked, or, once the picked change is older than it (an aged bookmark, a page left open), the shortest whose Since switch lists the change
function windowOnShow() {
	const w = panels.dataset.window || DEFAULT_WINDOW;
	const change = panels.dataset.change;
	if (!change) return w;
	// the switches are drawn from the shortest period to the longest
	const listing = Array.from(document.querySelectorAll<HTMLSelectElement>('select[data-msince]'))
		.filter((m) => Array.from(m.options).some((o) => o.value === change))
		.map((m) => m.dataset.msince);
	return listing.includes(w) ? w : (listing[0] ?? w);
}
function applyWindow() {
	const w = windowOnShow();
	if (panels.dataset.change) panels.dataset.window = w;
	for (const b of document.querySelectorAll<HTMLElement>('button[data-window]'))
		attr(b, 'aria-pressed', String(b.dataset.window === w));
	for (const a of document.querySelectorAll<HTMLElement>('.side [data-view]'))
		if (a.dataset && a.dataset.view === 'measures') attr(a, 'href', measuresHash(w));
	applyChange(w);
}
// the picked change's section in place of the period's; a change the page no longer lists, as a bookmark may name, leaves the period on show
function applyChange(w: string) {
	const change = panels.dataset.change;
	let found = false;
	for (const s of document.querySelectorAll<HTMLElement>('.msince')) {
		const on = s.dataset.change === change;
		if (on) found = true;
		if (on) attr(s, 'data-on', '');
		else s.removeAttribute('data-on');
	}
	if (found) panels.dataset.compared = 'true';
	else delete panels.dataset.compared;
	for (const m of document.querySelectorAll<HTMLSelectElement>('select[data-msince]'))
		m.value = found && m.dataset.msince === w ? (change ?? '') : '';
}
// on a wide window only the content scrolls, so move that alone, never the page with its sidebar; on a narrow one the page scrolls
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
// a period picked, by its button or its key, or a change in its Since switch: shown, and the URL follows it in place, so Back still returns to the view before, not to each period. A period picked leaves any change behind
function pickWindow(w: string, change = '') {
	panels.dataset.window = w;
	if (change) panels.dataset.change = change;
	else delete panels.dataset.change;
	applyWindow();
	// its bars drawn from nothing, so the eye reads the new period's money as new; taken off first so a second pick draws it again, and gone with the next live swap, which redraws none
	const shown = change ? 'since-' + change : w;
	const win = document.querySelector<HTMLElement>('.mwin[data-window="' + shown + '"]');
	if (win) {
		win.removeAttribute('data-drawn');
		// reading its box makes the browser lay it out, so the animation starts again
		win.getBoundingClientRect();
		win.setAttribute('data-drawn', '');
	}
	const url = change ? measuresHash(w) : '#measures/' + w;
	try {
		if (typeof history === 'object' && history.replaceState) history.replaceState(null, '', url);
		else location.hash = url;
	} catch {}
}
// a change picked in a period's Since switch, or "no change picked", which shows the period again; whether the event was that switch's
function changePicked(e: Event): boolean {
	const target = e.target;
	const menu =
		target instanceof Element ? target.closest<HTMLSelectElement>('select[data-msince]') : null;
	if (!menu) return false;
	pickWindow(menu.dataset.msince || DEFAULT_WINDOW, menu.value);
	return true;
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
		const t = e.target instanceof HTMLElement ? e.target : null;
		if (
			t &&
			(t.closest('input, textarea, select, [contenteditable], dialog') || t.isContentEditable)
		)
			return;
		if (!document.querySelectorAll('button[data-window]').length) return;
		if (e.preventDefault) e.preventDefault();
		pickWindow(w);
	});
// a link to a section of the view on show (`data-to`): brought into view and focused, the URL left on its view; whether the click was one
function jumpTo(t: Element | null, e: MouseEvent): boolean {
	const to = t && t.closest<HTMLElement>('a[data-to]');
	if (!to) return false;
	const id = to.dataset.to;
	const section = id && document.getElementById ? document.getElementById(id) : null;
	if (!section) return true;
	if (e.preventDefault) e.preventDefault();
	// a row of Your move that stands behind its family's Show more
	showRow(section);
	bringIntoView(section);
	if (section.focus) section.focus({ preventScroll: true });
	return true;
}
// the run header stands outside the panels: its building now is such a link, to Today's Building
if (typeof document.addEventListener === 'function')
	document.addEventListener('click', (e) => {
		const t = e.target instanceof Element ? e.target : null;
		if (t && t.closest('#cards')) jumpTo(t, e);
	});
panels.onclick = (e: MouseEvent) => {
	const t = e.target instanceof Element ? e.target : null;
	if (fleetClick(t)) return;
	if (surveyClick(t)) return;
	if (closeClick(t)) return;
	const win = t && t.closest<HTMLElement>('button[data-window]');
	if (win) {
		const w = win.dataset.window;
		if (w !== undefined) pickWindow(w);
		return;
	}
	// a row the Measures' Change first names: opened, brought into view and lit for a moment, the URL left on its view
	const jump = t && t.closest<HTMLElement>('a[data-lost]');
	if (jump) {
		const lost = jump.dataset.lost;
		const row =
			lost !== undefined && document.getElementById ? document.getElementById(lost) : null;
		if (!(row instanceof HTMLDetailsElement)) return;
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
	if (jumpTo(t, e)) return;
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
	const gfold = t && t.closest<HTMLElement>('button[data-gfold]');
	const ffold = t && t.closest<HTMLElement>('button[data-ffold]');
	const clear = t && t.closest<HTMLElement>('button[data-clear]');
	if (ffold) {
		filtersOpen = !filtersOpen;
		applyTable();
		return;
	}
	if (clear) {
		tableState = { ...tableState, states: [], outcome: 'any' };
		saveTable();
		applyTable();
		return;
	}
	if (gfold) {
		const state = gfold.dataset.gfold;
		if (state !== undefined) foldGroup(state);
		return;
	}
	if (fold) {
		const state = fold.dataset.mat;
		if (state === undefined) return;
		folds[state] = !folded(state);
		saveFolds();
		foldInPlace(state);
		return;
	}
	if (help) {
		const id = help.dataset.help;
		if (id === undefined) return;
		if (helpOpen.has(id)) helpOpen.delete(id);
		else helpOpen.add(id);
		applyHelp();
		return;
	}
	if (copy) {
		try {
			const text = copy.dataset.copy;
			if (text !== undefined) void navigator.clipboard.writeText(text).then(() => copied(copy));
		} catch {}
		return;
	}
	if (go) {
		// a count on the Overview: the Table, filtered to it, with focus on the filter so a keyboard follows
		const goto = go.dataset.goto;
		if (goto === undefined) return;
		if (e.preventDefault) e.preventDefault();
		tableState = { ...tableState, outcome: goto };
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
		const key = sorter.dataset.sort ?? null;
		tableState = { ...tableState, sort: key, dir: tableState.sort === key ? -tableState.dir : 1 };
	} else if (pick) {
		tableState = { ...tableState, outcome: pick.dataset.pick ?? 'any' };
	} else if (chip) {
		const s = chip.dataset.chip;
		if (s === undefined) return;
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
panels.onchange = (e: Event) => {
	if (!changePicked(e)) fleetChange(e);
};
// Each view has its own URL, its name after the #: the bar's links set it, Back and Forward move between them, and a bare URL opens the first view. The Measures add their period after a slash (#measures/7, #measures/90; #measures alone is 30 days), and a change to the setup after a second. The choice lives on the panels element, so a refresh of its content keeps it.
// a view and, on the Measures, its period and the change picked
type Route = { view: string; window: string | null; change?: string };
function routeOfUrl(): Route | null {
	try {
		const [view = '', period, change] = decodeURIComponent(location.hash.slice(1)).split('/');
		if (!VIEWS.includes(view)) return null;
		return {
			view,
			window:
				view === 'measures'
					? period !== undefined && WINDOWS.includes(period)
						? period
						: DEFAULT_WINDOW
					: null,
			...(change !== undefined && /^\d+$/.test(change) ? { change } : {})
		};
	} catch {
		return null;
	}
}
function follow(route: Route) {
	show(route.view);
	if (route.window === null) return;
	panels.dataset.window = route.window;
	if (route.change) panels.dataset.change = route.change;
	else delete panels.dataset.change;
	applyWindow();
}
// the page's one stream of events, and the address it listens to; none until the script has run through
let stream: EventSource | null = null;
let heard = '';
// The figures of the Measures are most of what the server draws, so they are asked for only while their tab is open: a view that needs another stream takes the place of the one before.
function listen() {
	const url = panels.dataset.view === 'measures' ? '/events?view=measures' : '/events';
	if (url === heard) return;
	if (stream) stream.close();
	heard = url;
	stream = new EventSource(url);
	stream.onmessage = drawEvent;
}
function show(view: string) {
	panels.dataset.view = view;
	if (stream) listen();
	for (const b of document.querySelectorAll<HTMLElement>('.side [data-view]')) {
		if (!b.dataset) continue;
		b.dataset.on = String(b.dataset.view === view);
		if (b.dataset.on === 'true') {
			attr(b, 'aria-current', 'page');
			// the scrolling region is named for the view it holds, as its link in the sidebar names it
			const name = nameOf(b);
			if (name !== '') attr(scroller, 'aria-label', name);
		} else if (b.removeAttribute) b.removeAttribute('aria-current');
	}
	boardEdge();
	// a view picked in the narrow bar's More closes it
	const more = document.getElementById ? document.getElementById('side-in') : null;
	if (more && more.matches && more.matches(':popover-open')) more.hidePopover();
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
	const was = seen;
	const moved = was === null ? [] : rows.filter((r) => !was.includes(r.dataset.id));
	if (moved.length) {
		const names = moved.map((r) =>
			[r.dataset.named || '', r.dataset.title || ''].filter(Boolean).join(' ')
		);
		const said = names.join(', ') + ' moved to Waiting on you';
		// clear first so an identical message is read again
		if (live) {
			live.textContent = '';
			requestAnimationFrame(() => {
				live.textContent = said;
			});
		}
	}
	seen = ids;
}
function tick() {
	const now = Date.now();
	for (const t of document.querySelectorAll<HTMLElement>('time[data-since]')) {
		const since = t.dataset.since;
		if (since === undefined) continue;
		const ms = now - Date.parse(since);
		t.textContent = t.dataset.ago === undefined ? elapsed(ms) : ago(ms);
	}
	for (const t of document.querySelectorAll<HTMLElement>('time[data-until]')) {
		const until = t.dataset.until;
		if (until === undefined) continue;
		const left = Date.parse(until) - now;
		// in whole minutes where nothing hangs on the second, so the header does not count beside the person's work
		t.textContent =
			t.dataset.whole === undefined
				? countdown(left)
				: left > 60000
					? String(Math.ceil(left / 60000)) + ' min'
					: 'under a minute';
	}
}
function drawEvent(e: MessageEvent<string>) {
	const drawn: unknown = JSON.parse(e.data);
	if (typeof drawn !== 'string') return;
	// a swap that changes the focused sort header, chip, Open all, Fleet switch, help, copy or Feature button, fold or link loses its focus; put focus back on its twin. A Fleet line's action is put back by the Fleet's own script (`restoreFleetFocus`), on its own line, as two lines' buttons share their action
	const active = document.activeElement;
	const was = active instanceof HTMLElement ? active : null;
	const data: DOMStringMap = (was && was.dataset) || {};
	// a Fleet switch carries its data attribute with no value, so presence alone names it
	const key =
		[
			'sort',
			'chip',
			'pick',
			'window',
			'msince',
			'openall',
			'fchip',
			'fopen',
			'ffilter',
			'fbatch',
			'smake',
			'cgo',
			'cgoall',
			'help',
			'copy',
			'feature',
			'fold',
			'mat',
			'gfold'
		].find((k) => data[k]) ||
		['fall', 'flook'].find((k) => data[k] !== undefined) ||
		(was && was.tagName === 'A' && was.getAttribute('href') ? 'href' : null);
	const value = key && (key === 'href' ? (was ? was.getAttribute('href') : null) : data[key]);
	// links can share an href, so remember which of them had focus
	const pool = () =>
		Array.from(
			document.querySelectorAll<HTMLElement>(
				key === 'href' ? 'a[href]' : '[data-' + String(key) + ']'
			)
		).filter(
			(n) =>
				(key === 'href' ? n.getAttribute('href') : key === null ? undefined : n.dataset[key]) ===
				value
		);
	const nth = key && was ? Math.max(0, pool().indexOf(was)) : 0;
	const kept: [string, number, number, number][] = [];
	for (const sel of SCROLLERS) {
		document
			.querySelectorAll(sel)
			.forEach((n, i) => kept.push([sel, i, n.scrollTop, n.scrollLeft]));
	}
	// the folds the person opened, by key, open again after the swap; the drawer's hidden copies are no choice of theirs, so a fold closed in the open drawer stays closed
	const foldOf = (d: HTMLElement) => (d.dataset && d.dataset.key) || null;
	const opened = Array.from(document.querySelectorAll<HTMLElement>('details[open][data-key]'))
		.filter((d) => !d.closest('.drawers'))
		.map(foldOf)
		.filter(Boolean);
	const before = typeof glanceBefore === 'function' ? glanceBefore() : null;
	const [above = '', main = ''] = drawn.split(MAIN);
	const [top = '', counts = ''] = above.split(SIDE);
	const head = document.getElementById('top');
	if (head) swapIn(head, top);
	swapCounts(counts);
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
	applySurvey();
	applyClose();
	applyGo();
	applyWindow();
	applyOpenAll();
	boardEdge();
	announce();
	applyHelp();
	applyFolds();
	tick();
	// a box of the Survey's that scrolls sideways keeps its tab stop (src/browser/scrollers.ts)
	if (typeof fitScrollers === 'function') fitScrollers();
	// the glance script, when the page has it, marks what this event moved
	if (typeof glanceAfter === 'function') glanceAfter(before);
}
listen();
applyTable();
applyFleet();
applyWindow();
announce();
applyFolds();
tick();
setInterval(tick, 1000);
