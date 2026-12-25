// The Logbook page's tabs (`tabsHtml` in src/ui-logbook-tabs.ts), by the usual tab pattern: one Tab stop, the arrow keys, Home and End. The open tab is in the address, so a reload or a shared link opens it again, and an address that names a Build, a part of the map or a round of the Review opens the tab that holds it.
// the tab the person or the address opened; null leaves the one the server drew open
let tabOpen: string | null = null;
// the map's sideways scroll as its tab closed, as a browser may forget the scroll of what it does not draw
let tabMapX: number | undefined;

const tabButtons = () =>
	Array.from(document.querySelectorAll<HTMLElement>('.lb-tabs [role="tab"]'));
const tabPanel = (tab: HTMLElement) =>
	document.getElementById(tab.getAttribute('aria-controls') ?? '');

// draws the tab of this name open and the rest closed; false, and nothing changed, where the page has no such tab
function tabMark(name: string | null): boolean {
	const tabs = tabButtons();
	if (!tabs.some((t) => t.dataset.tab === name)) return false;
	for (const t of tabs) {
		const on = t.dataset.tab === name;
		t.setAttribute('aria-selected', String(on));
		t.tabIndex = on ? 0 : -1;
		const panel = tabPanel(t);
		if (panel) panel.hidden = !on;
	}
	return true;
}

function tabShow(name: string | null): boolean {
	const map = document.querySelector('.wf-map');
	const shown = map !== null && map.closest('[hidden]') === null;
	const x = map?.scrollLeft;
	if (!tabMark(name)) return false;
	tabOpen = name;
	if (map && shown && name !== 'map') tabMapX = x;
	if (map && !shown && name === 'map') {
		// the first time it opens it shows the part in flight, which nothing could measure while the map was not drawn
		if (tabMapX === undefined) mapReveal();
		else map.scrollLeft = tabMapX;
		mapEdge();
	}
	return true;
}

// a tab the person picks: the address names it, or, for the map, the part they have open there
function tabPick(tab: HTMLElement) {
	const name = tab.dataset.tab;
	if (name === undefined || !tabShow(name)) return;
	const at = name === 'map' && mapChosen ? mapChosen : name;
	history.replaceState(null, '', '#' + encodeURIComponent(at));
}

// opens the tab the address names, or the one that holds the element it names, and brings that element into view. An address that names nothing on the page leaves the tab as it is.
function tabFollow() {
	const id = decodeURIComponent(location.hash.slice(1));
	if (id === '' || tabShow(id)) return;
	const named = document.getElementById(id);
	const panel = named?.closest<HTMLElement>('[role="tabpanel"]');
	const tab = tabButtons().find((t) => t.getAttribute('aria-controls') === panel?.id);
	if (!named || !tab) return;
	const from = document.activeElement;
	const inMap = tab.dataset.tab === 'map';
	tabShow(tab.dataset.tab ?? null);
	if (inMap) mapReveal();
	named.scrollIntoView({ block: inMap ? 'nearest' : 'start' });
	// a link followed out of the tab it was in takes the focus along, as it would be left on nothing
	if (from?.closest('[role="tabpanel"][hidden]')) named.focus({ preventScroll: true });
}

// after a live event drew the page again, its first tab open
function tabRestore() {
	if (tabOpen !== null) tabMark(tabOpen);
}

document.addEventListener('click', (e) => {
	const tab =
		e.target instanceof Element ? e.target.closest<HTMLElement>('.lb-tabs [role="tab"]') : null;
	if (tab) tabPick(tab);
});
document.addEventListener('keydown', (e) => {
	const tab =
		e.target instanceof Element ? e.target.closest<HTMLElement>('.lb-tabs [role="tab"]') : null;
	// a key pressed with another is the browser's own, as Alt and the left arrow go back
	if (!tab || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
	const tabs = tabButtons();
	const at = tabs.indexOf(tab);
	const to = new Map([
		['ArrowRight', (at + 1) % tabs.length],
		['ArrowLeft', at - 1],
		['Home', 0],
		['End', -1]
	]).get(e.key);
	const next = to === undefined ? undefined : tabs.at(to);
	if (!next) return;
	e.preventDefault();
	tabPick(next);
	next.focus();
});
addEventListener('hashchange', () => {
	// back to the address without a name: the tab the page opens on
	if (location.hash === '') tabShow(tabButtons()[0]?.dataset.tab ?? null);
	else tabFollow();
});
tabFollow();
