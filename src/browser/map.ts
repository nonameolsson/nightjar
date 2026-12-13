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
// scrolls the map sideways so the open box shows clear of the edges' fades, in the middle of the region, unless it shows already
function mapReveal() {
	const region = document.querySelector('.wf-map');
	const box = region ? region.querySelector('a.wm-on') : null;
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
// tells a screen reader which box's detail now shows, as the panel changes in place
function mapSay(id: string) {
	const said = document.querySelector<HTMLElement>('[data-said]');
	const panel = document.getElementById(id);
	if (said && panel) said.textContent = 'Showing ' + (panel.getAttribute('aria-label') ?? '');
}
function mapShow(view: string) {
	const loop = mapLoop();
	if (!loop) return;
	loop.dataset.view = view;
	for (const x of loop.querySelectorAll<HTMLElement>('button[data-show]'))
		x.setAttribute('aria-pressed', String(x.dataset.show === view));
}
// after a live page's content comes again: the view and the open box the person chose, and the map's sideways scroll where it was
function mapRestore(x?: number) {
	if (mapView) mapShow(mapView);
	const loop = mapLoop();
	const kept = typeof x === 'number';
	if (!mapSelect(mapChosen, !kept) && loop) mapSelect(loop.dataset.first, !kept);
	const region = document.querySelector('.wf-map');
	if (region && kept) region.scrollLeft = x;
	mapEdge();
}
document.addEventListener('click', (e) => {
	const a = e.target instanceof Element ? e.target.closest<HTMLElement>('a[data-box]') : null;
	const box = a ? a.dataset.box : undefined;
	if (box !== undefined && mapSelect(box)) {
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
