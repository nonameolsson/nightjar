// The theme: System follows the machine's scheme, Light or Dark holds one, kept in the browser as `nightjar-theme`. It runs in the head, before the body is drawn, so a held theme never flashes the other; the switch in the sidebar's foot sets it and marks which is pressed.
(() => {
	// a page stand-in (the specs') may have no root or no listeners: the theme is then left to the scheme
	const root: HTMLElement | undefined = document.documentElement;
	if (!root || typeof document.addEventListener !== 'function') return;
	const read = (): string => {
		try {
			const kept = localStorage.getItem('nightjar-theme');
			if (kept === 'light' || kept === 'dark') return kept;
		} catch {}
		return 'system';
	};
	const apply = (theme: string) => {
		if (theme === 'system') root.removeAttribute('data-theme');
		else root.setAttribute('data-theme', theme);
		for (const b of Array.from(document.querySelectorAll<HTMLElement>('[data-theme-set]')))
			b.setAttribute('aria-pressed', String(b.dataset.themeSet === theme));
	};
	apply(read());
	document.addEventListener('DOMContentLoaded', () => {
		apply(read());
	});
	document.addEventListener('click', (e) => {
		const button = e.target instanceof Element ? e.target.closest('[data-theme-set]') : null;
		if (!(button instanceof HTMLElement)) return;
		const theme = button.dataset.themeSet ?? 'system';
		try {
			if (theme === 'system') localStorage.removeItem('nightjar-theme');
			else localStorage.setItem('nightjar-theme', theme);
		} catch {}
		apply(theme);
		// the tab's icon and the window's bar follow the scheme in view
		root.dispatchEvent(new Event('nightjar-theme'));
	});
	// a live swap that redraws the sidebar brings the switch again as the server draws it
	if (typeof MutationObserver === 'function')
		new MutationObserver(() => {
			const want = read();
			for (const b of Array.from(document.querySelectorAll<HTMLElement>('[data-theme-set]')))
				if (b.getAttribute('aria-pressed') !== String(b.dataset.themeSet === want)) {
					apply(want);
					return;
				}
		}).observe(document, { childList: true, subtree: true });
})();
