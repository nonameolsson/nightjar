// The theme and the look: System follows the machine's scheme, Light or Dark holds one, kept in the browser as `nightjar-theme`; Quiet is the page's own look, Dusk the docs site's colours and Dusk 2 its sizes and shapes too, kept as `nightjar-look`. It runs in the head, before the body is drawn, so a held theme or look never flashes the other; the switches in the sidebar's foot set them and mark which is pressed.
(() => {
	// a page stand-in (the specs') may have no root or no listeners: the theme is then left to the scheme
	const root: HTMLElement | undefined = document.documentElement;
	if (!root || typeof document.addEventListener !== 'function') return;
	// each switch: where the browser keeps it, the root's attribute, its buttons' attribute, and its choices, the first the one nothing is kept for
	const all = [
		{
			key: 'nightjar-theme',
			attr: 'data-theme',
			set: 'data-theme-set',
			choices: ['system', 'light', 'dark']
		},
		{
			key: 'nightjar-look',
			attr: 'data-look',
			set: 'data-look-set',
			choices: ['quiet', 'dusk', 'dusk2']
		}
	] as const;
	type Switch = (typeof all)[number];
	// a page drawn in one look, as the factory is (docs/adr/0071), keeps it: only the theme is the person's there
	const { dataset }: { readonly dataset?: DOMStringMap } = root;
	const switches = all.filter((s) => dataset?.holdsLook === undefined || s.key !== 'nightjar-look');
	const read = (s: Switch): string => {
		try {
			const kept = localStorage.getItem(s.key);
			for (const choice of s.choices) if (choice === kept) return choice;
		} catch {}
		return s.choices[0];
	};
	const buttons = (s: Switch) => Array.from(document.querySelectorAll<HTMLElement>(`[${s.set}]`));
	const apply = (s: Switch, choice: string) => {
		if (choice === s.choices[0]) root.removeAttribute(s.attr);
		else root.setAttribute(s.attr, choice);
		for (const b of buttons(s))
			b.setAttribute('aria-pressed', String(b.getAttribute(s.set) === choice));
	};
	// an installed page's window bar takes the Canvas in view, once the stylesheet is there to say it
	const paintBar = () => {
		if (typeof getComputedStyle !== 'function') return;
		const canvas = getComputedStyle(root).getPropertyValue('--canvas').trim();
		if (canvas === '') return;
		for (const m of Array.from(document.querySelectorAll('meta[name="theme-color"]')))
			m.setAttribute('content', canvas);
	};
	for (const s of switches) apply(s, read(s));
	document.addEventListener('DOMContentLoaded', () => {
		for (const s of switches) apply(s, read(s));
		paintBar();
	});
	if (typeof matchMedia === 'function')
		matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintBar);
	document.addEventListener('click', (e) => {
		if (!(e.target instanceof Element)) return;
		for (const s of switches) {
			const choice = e.target.closest(`[${s.set}]`)?.getAttribute(s.set);
			if (choice === null || choice === undefined) continue;
			try {
				if (choice === s.choices[0]) localStorage.removeItem(s.key);
				else localStorage.setItem(s.key, choice);
			} catch {}
			apply(s, choice);
			paintBar();
			// the tab's icon follows the colours in view
			root.dispatchEvent(new Event('nightjar-theme'));
		}
	});
	// another tab of the page changed a choice: this one follows it (a null key is the whole store cleared)
	if (typeof addEventListener === 'function')
		addEventListener('storage', (e) => {
			if (e.key !== null && !switches.some((s) => s.key === e.key)) return;
			for (const s of switches) apply(s, read(s));
			paintBar();
			root.dispatchEvent(new Event('nightjar-theme'));
		});
	// a live swap that redraws the sidebar brings the switches again as the server draws them
	if (typeof MutationObserver === 'function')
		new MutationObserver(() => {
			for (const s of switches) {
				const want = read(s);
				if (
					buttons(s).some(
						(b) => b.getAttribute('aria-pressed') !== String(b.getAttribute(s.set) === want)
					)
				)
					apply(s, want);
			}
		}).observe(document, { childList: true, subtree: true });
})();
