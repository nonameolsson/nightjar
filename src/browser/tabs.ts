// The Logbook page's tabs (`tabsHtml` in src/ui-logbook-tabs.ts), by the usual tab pattern: one Tab stop, the arrow keys, Home and End. The open tab is in the address, so a reload or a shared link opens it again, and an address that names a Build, a part of the map or a round of the Review opens the tab that holds it.
// the tab the person or the address opened; null leaves the one the server drew open
let tabOpen: string | null = null;
// the map's sideways scroll as its tab closed, as a browser may forget the scroll of what it does not draw
let tabMapX: number | undefined;

const tabButtons = () =>
	Array.from(document.querySelectorAll<HTMLElement>('.lb-tabs [role="tab"]'));
const tabPanel = (tab: HTMLElement) =>
	document.getElementById(tab.getAttribute('aria-controls') ?? '');

// the link the person followed to a name on this page: the browser takes the focus off it before the address changes
let tabLink: Element | null = null;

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
	// an emptied To settle has said what it had to
	if (name !== 'settle') for (const el of document.querySelectorAll('[data-emptied]')) el.remove();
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
	const from = tabLink ?? document.activeElement;
	tabLink = null;
	const id = decodeURIComponent(location.hash.slice(1));
	if (id === '' || tabShow(id)) return;
	const named = document.getElementById(id);
	const panel = named?.closest<HTMLElement>('[role="tabpanel"]');
	const tab = tabButtons().find((t) => t.getAttribute('aria-controls') === panel?.id);
	if (!named || !tab) return;
	const toRed = id === 'red-check';
	const inMap = tab.dataset.tab === 'map';
	tabShow(tab.dataset.tab ?? null);
	if (inMap) mapReveal();
	// the red check the status box leads to shows its output at once
	if (toRed) named.querySelector('details')?.setAttribute('open', '');
	named.scrollIntoView({ block: inMap ? 'nearest' : 'start' });
	// a link followed out of the tab it was in takes the focus along, as it would be left on nothing, and so does the status box's to the red check
	if (!toRed && !from?.closest('[role="tabpanel"][hidden]')) return;
	// a part's detail on the map takes no focus of its own
	if (named.tabIndex < 0) named.tabIndex = -1;
	named.focus({ preventScroll: true });
}

// The To settle tab the person has open after its last thing was settled, or a build took the Feature: the page is drawn without it, so it is put back with one line that says what happened, which the status box carries (`data-settled`), and what their last press said. It goes once they open another tab.
function tabEmptied(): HTMLElement | null {
	const first = tabButtons()[0];
	const firstPanel = first && tabPanel(first);
	if (!first || !firstPanel) return null;
	const tab = document.createElement('button');
	tab.type = 'button';
	tab.id = 'lb-settle-tab';
	tab.dataset.tab = 'settle';
	tab.setAttribute('role', 'tab');
	tab.setAttribute('aria-controls', 'lb-settle');
	tab.textContent = 'To settle';
	const panel = document.createElement('div');
	panel.id = 'lb-settle';
	panel.className = 'lb-panel';
	panel.tabIndex = 0;
	panel.setAttribute('role', 'tabpanel');
	panel.setAttribute('aria-labelledby', tab.id);
	const said = document.createElement('p');
	said.className = 'empty';
	said.textContent =
		document.querySelector<HTMLElement>('.lb-standing')?.dataset.settled ??
		'Nothing here waits on you now.';
	panel.append(said);
	// where the scripts that send a pick and a call say what they did, as in the tab before it emptied
	for (const at of ['data-said', 'data-call-said']) {
		const line = document.createElement('p');
		line.className = 'lb-said';
		line.setAttribute('role', 'status');
		line.setAttribute(at, '');
		panel.append(line);
	}
	for (const el of [tab, panel]) el.dataset.emptied = '';
	first.after(tab);
	firstPanel.after(panel);
	return panel;
}

// after a live event drew the page again, its first tab open. `was` had the focus before it.
function tabRestore(was: Element | null = null) {
	if (tabOpen === null || tabMark(tabOpen) || tabOpen !== 'settle') return;
	const panel = tabEmptied();
	tabMark('settle');
	// the control they were on is gone with the rest of the tab
	if (tabLeft(was)) panel?.focus({ preventScroll: true });
}

// whether the focus was in To settle, or on its tab, and is now on nothing
let tabHad = false;
const tabLeft = (was: Element | null) => tabHad && was !== null && !was.isConnected;
document.addEventListener('focusin', (e) => {
	tabHad = e.target instanceof Element && e.target.closest('#lb-settle, #lb-settle-tab') !== null;
});

document.addEventListener('click', (e) => {
	if (!(e.target instanceof Element)) return;
	tabLink = e.target.closest('a[href^="#"]');
	const tab = e.target.closest<HTMLElement>('.lb-tabs [role="tab"]');
	if (tab) {
		tabPick(tab);
		return;
	}
	// the status box's button: the tab its move is made in, the focus with it
	const name = e.target.closest<HTMLElement>('[data-opens-tab]')?.dataset.opensTab;
	const to = tabButtons().find((t) => t.dataset.tab === name);
	if (!to) return;
	tabPick(to);
	const panel = tabPanel(to);
	panel?.focus({ preventScroll: true });
	panel?.scrollIntoView({ block: 'nearest' });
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
