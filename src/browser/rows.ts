// The keys of Today, the Board and the Table, the ones the Fleet's lines answer to (`fleetKey` in src/browser/fleet.ts): j and k move to the next and the previous Feature shown, onto its title, o opens its drawer and g is its Give the Go, which asks first. On every view, ? opens How this works.
// a Feature as each view draws it: Today's rows and lines, the Board's cards, the Table's rows
const ROWS = 'article.yrow[data-id], article.entry[data-id], tr[data-id]';
const ROW_VIEWS: readonly string[] = ['today', 'board', 'table'];
const shownFeatures = () =>
	Array.from(document.querySelectorAll<HTMLElement>(ROWS)).filter(
		(r) => r.offsetParent !== null && rowTitle(r) !== null
	);
// what a row's focus rests on: its title, which opens the drawer, else its first link
const rowTitle = (row: HTMLElement) =>
	row.querySelector<HTMLElement>('button[data-feature]') ??
	row.querySelector<HTMLElement>('a[href]');
function rowsKey(e: KeyboardEvent): void {
	if (e.ctrlKey || e.metaKey || e.altKey) return;
	const t = e.target instanceof HTMLElement ? e.target : null;
	if (t && (t.closest('input, textarea, select, [contenteditable], dialog') || t.isContentEditable))
		return;
	if (e.key === '?') {
		const help = Array.from(document.querySelectorAll<HTMLElement>('.how-open')).find(
			(b) => b.offsetParent !== null
		);
		if (!help) return;
		e.preventDefault();
		help.click();
		return;
	}
	if (!ROW_VIEWS.includes(panels.dataset.view ?? '')) return;
	const on = t ? t.closest<HTMLElement>(ROWS) : null;
	if (e.key === 'j' || e.key === 'k') {
		const rows = shownFeatures();
		const at = on ? rows.indexOf(on) : -1;
		// with no row in focus, j starts at the first and k at the last
		const to = at === -1 ? (e.key === 'j' ? 0 : rows.length - 1) : at + (e.key === 'j' ? 1 : -1);
		const row = rows[to];
		if (!row) return;
		e.preventDefault();
		rowTitle(row)?.focus();
		row.scrollIntoView({ block: 'nearest' });
		return;
	}
	if (!on || (e.key !== 'o' && e.key !== 'g')) return;
	const button = on.querySelector<HTMLElement>(
		e.key === 'o' ? 'button[data-feature]' : 'button[data-cgo]'
	);
	if (!button) {
		if (e.key === 'g') fleetSay('This Feature offers no Give the Go here');
		return;
	}
	e.preventDefault();
	button.focus();
	button.click();
}
if (typeof addEventListener === 'function') addEventListener('keydown', rowsKey);
