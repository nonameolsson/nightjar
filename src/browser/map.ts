let mapChosen: string | null | undefined = null;
let mapView: string | null | undefined = null;
const mapLoop = () => document.querySelector<HTMLElement>('.wf-loop');
// whether the map runs on past the region's left or right edge, which fades it on that side
function mapEdge() {
	const region = document.querySelector('.wf-map');
	if (!region) return;
	region.classList.toggle('wf-less', region.scrollLeft > 1);
	region.classList.toggle(
		'wf-more',
		region.scrollWidth - 1 > region.scrollLeft + region.clientWidth
	);
}
// scrolls the map sideways so the open box, or with none open the ring of the part in flight, or else the last part that is the person's move, shows clear of the edges' fades, in the middle of the region, unless it shows already
function mapReveal() {
	const region = document.querySelector('.wf-map');
	const yours = region?.querySelectorAll('.lb-is-handed > a');
	const box =
		region?.querySelector('a.wm-on') ??
		region?.querySelector('.wm-run') ??
		yours?.item(yours.length - 1);
	if (!region || !box) return;
	const b = box.getBoundingClientRect();
	const r = region.getBoundingClientRect();
	const fade = 56;
	const clipped =
		(r.left + fade > b.left && region.scrollLeft > 1) ||
		(b.right > r.right - fade && region.scrollWidth - 1 > region.scrollLeft + region.clientWidth);
	if (clipped) region.scrollLeft += b.left + b.width / 2 - (r.left + r.width / 2);
	mapEdge();
}
function mapSelect(id: string | null | undefined, reveal = true): boolean {
	const loop = mapLoop();
	const panel = id ? document.getElementById(id) : null;
	if (!loop || !panel || !panel.classList.contains('wf-box')) return false;
	for (const p of loop.querySelectorAll<HTMLElement>('.wf-box')) p.hidden = p !== panel;
	for (const a of document.querySelectorAll<HTMLElement>('[data-box]')) {
		const on = a.dataset.box === id;
		a.classList.toggle('wm-on', on);
		if (on) a.setAttribute('aria-current', 'true');
		else a.removeAttribute('aria-current');
	}
	// a Review's round or fix, on the map and as a row of the phone's list, says whether its entries are the panel that shows
	for (const o of document.querySelectorAll<HTMLElement>('[data-open]'))
		o.setAttribute('aria-expanded', String(o.dataset.open === id));
	if (reveal) {
		// a box the person picks brings its detail in; a live swap keeps it still
		panel.classList.remove('wf-in');
		// eslint-disable-next-line @typescript-eslint/no-meaningless-void-operator -- reading it restarts the detail's entrance
		void panel.offsetWidth;
		panel.classList.add('wf-in');
		mapReveal();
	}
	return true;
}
// closes the part a person picked, back to none open, as a Logbook's map opens with: the address then names the map's tab. A Workflow's page always has one open (`data-first`), so there it does nothing
function mapClose(): boolean {
	const loop = mapLoop();
	const on = document.querySelector('[data-box].wm-on');
	// not one in a tab that is closed, which the person does not see
	if (!loop || loop.dataset.first || !on || loop.closest('[hidden]')) return false;
	for (const p of loop.querySelectorAll<HTMLElement>('.wf-box')) p.hidden = true;
	for (const a of document.querySelectorAll('[data-box]')) {
		a.classList.remove('wm-on');
		a.removeAttribute('aria-current');
	}
	for (const o of document.querySelectorAll('[data-open]'))
		o.setAttribute('aria-expanded', 'false');
	mapChosen = null;
	mapSay(null);
	history.replaceState(null, '', '#map');
	return true;
}
// tells a screen reader which box's detail now shows, as the panel changes in place, or nothing where none is open. The map has a line of its own for it, as a Logbook page's To settle tab has one too (`data-said`, src/browser/reply.ts)
function mapSay(id: string | null) {
	const said = mapLoop()?.querySelector<HTMLElement>('[data-map-said]');
	const panel = id === null ? null : document.getElementById(id);
	if (said) said.textContent = panel ? 'Showing ' + (panel.getAttribute('aria-label') ?? '') : '';
}
function mapShow(view: string) {
	const loop = mapLoop();
	if (!loop) return;
	loop.dataset.view = view;
	for (const x of loop.querySelectorAll<HTMLElement>('button[data-show]'))
		x.setAttribute('aria-pressed', String(x.dataset.show === view));
}
// after a live page's content comes again: the view and the open box the person chose, and the map's sideways scroll where it was. A Workflow's page names the box it opens on (`data-first`); a Logbook names none, so no part is open until a person picks one
function mapRestore(x?: number) {
	if (mapView) mapShow(mapView);
	const loop = mapLoop();
	const kept = typeof x === 'number';
	if (!mapSelect(mapChosen, !kept) && !mapSelect(loop?.dataset.first, !kept) && !kept) mapReveal();
	const region = document.querySelector('.wf-map');
	if (region && kept) region.scrollLeft = x;
	mapEdge();
}
// opens the entries of a round or a fix under the map, or, where they are open, gives the page back to the Review's own panel; the control keeps the focus, and the address names what shows (`#review-round-2`)
function mapOpen(control: HTMLElement | SVGElement) {
	const was = control.getAttribute('aria-expanded') === 'true';
	const target = was ? control.dataset.part : control.dataset.open;
	if (!target || !mapSelect(target)) return;
	mapChosen = target;
	// a screen reader hears which entries now show, as it does for a part
	mapSay(target);
	history.replaceState(null, '', '#' + encodeURIComponent(target));
	// a row of the phone's list opens a panel that may sit below the fold: bring it into view
	if (!was && control.closest('.lb-stack'))
		document.getElementById(target)?.scrollIntoView({ block: 'nearest' });
}
document.addEventListener('keydown', (e) => {
	const t = e.target instanceof Element ? e.target : null;
	// a round on the map is a group, not a button, so it answers Enter and Space itself
	if (
		(e.key === 'Enter' || e.key === ' ') &&
		t instanceof SVGElement &&
		t.matches('g[data-open]')
	) {
		e.preventDefault();
		mapOpen(t);
		return;
	}
	// Escape closes the entries open, and leaves the focus where it is; typing in a field of the page (a reply, a note) keeps its own Escape
	const typing =
		t instanceof HTMLElement && t.matches('input, textarea, select, [contenteditable]');
	if (e.key === 'Escape' && !e.defaultPrevented && !typing) {
		const open = document.querySelector<HTMLElement>('[data-open][aria-expanded="true"]');
		// not one in a tab that is closed, which the person does not see
		if (open && !open.closest('[hidden]')) mapOpen(open);
		else mapClose();
	}
});
document.addEventListener('click', (e) => {
	const control = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-open]') : null;
	if (control) {
		mapOpen(control);
		return;
	}
	const a = e.target instanceof Element ? e.target.closest<HTMLElement>('a[data-box]') : null;
	const box = a ? a.dataset.box : undefined;
	// a second press on the open part closes it
	if (a?.classList.contains('wm-on') && mapClose()) e.preventDefault();
	else if (box !== undefined && mapSelect(box)) {
		e.preventDefault();
		mapChosen = box;
		history.replaceState(null, '', '#' + encodeURIComponent(box));
		mapSay(box);
		// a row of the table opens a detail that may sit below the fold: bring it into view
		const panel = document.getElementById(box);
		if (a?.closest('.wf-table') && panel) panel.scrollIntoView({ block: 'nearest' });
	}
	const b = e.target instanceof Element ? e.target.closest<HTMLElement>('button[data-show]') : null;
	if (b) {
		const show = b.dataset.show;
		mapView = show;
		if (show !== undefined) mapShow(show);
	}
});
document.addEventListener(
	'scroll',
	(e) => {
		if (e.target instanceof Element && e.target.classList.contains('wf-map')) mapEdge();
	},
	true
);
addEventListener('resize', mapEdge);
addEventListener('hashchange', () => {
	const id = decodeURIComponent(location.hash.slice(1));
	if (mapSelect(id)) mapChosen = id;
});
// a Workflow's page opens on its table on a phone, where the map would show only a box and a half; the switch still brings the map
const narrowLoop = mapLoop();
if (narrowLoop?.closest('.wf-plan') && matchMedia('(max-width: 760px)').matches) mapShow('table');
const mapHash = decodeURIComponent(location.hash.slice(1));
if (mapSelect(mapHash)) mapChosen = mapHash;
else mapRestore();
