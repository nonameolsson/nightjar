// What's new: after an upgrade, the sidebar's Changelog link is marked New until the person opens the Changelog, where each entry of a release newer than the one this browser last saw is marked New. The version this browser has seen is kept in it as `nightjar-seen-version`, one person's reading, as the theme is; the running one is the sidebar link's `data-running` (src/ui.ts). A browser that has seen none stores the running version and marks nothing. Versions compare by `isOlder` of src/version.ts, which the server writes ahead of this script (`WHATS_NEW_SCRIPT` in src/ui.ts): X.Y.Z as numbers, so 0.10.0 is newer than 0.9.9, and a version with no X.Y.Z is never older. Every page runs it, after the page is drawn.
(() => {
	const KEY = 'nightjar-seen-version';
	// a page stand-in (the specs') may have no document to search, or no element classes
	if (
		typeof document === 'undefined' ||
		!('querySelector' in document) ||
		typeof HTMLElement === 'undefined'
	)
		return;
	const link = document.querySelector('a[data-running]');
	if (!(link instanceof HTMLElement)) return;
	const running = link.dataset.running ?? '';
	if (running === '') return;
	// a browser that keeps nothing (storage off, or a stand-in without it) is told nothing new
	let seen: string | null;
	try {
		seen = localStorage.getItem(KEY);
	} catch {
		return;
	}
	const store = () => {
		try {
			localStorage.setItem(KEY, running);
		} catch {}
	};
	if (seen === null) {
		store();
		return;
	}
	const show = (mark: Element | null) => {
		if (mark instanceof HTMLElement) mark.hidden = false;
	};
	const log = document.querySelector('[data-changelog]');
	// any other page: the link is New while this browser has seen an older release than the one running
	if (log === null) {
		if (isOlder(seen, running)) show(link.querySelector('[data-new]'));
		return;
	}
	// the Changelog: each entry of a release newer than the one seen is New, and the running one is now seen
	for (const entry of Array.from(log.querySelectorAll('[data-version]'))) {
		if (entry instanceof HTMLElement && isOlder(seen, entry.dataset.version ?? ''))
			show(entry.querySelector('[data-new]'));
	}
	store();
})();
