// PROTOTYPE, throwaway: the Survey tab's variant switcher. `?variant=A|B|C` picks one, kept on <html> so it outlives each swap of the panels; the bar and ← → cycle it while the Survey is in view. "Make this the Feature" makes nothing here: it says what the real one would do.
{
	const KEYS = ['D', 'A', 'B', 'C'];
	const NAMES: Record<string, string> = {
		A: 'A · Map first',
		B: 'B · Candidates first',
		C: 'C · Report',
		D: 'D · Scatter and cards (the pick)'
	};
	const current = () => {
		const v = new URLSearchParams(location.search).get('variant') ?? 'D';
		return KEYS.includes(v) ? v : 'D';
	};
	const show = (v: string) => {
		if (document.documentElement.dataset['variant'] !== v)
			document.documentElement.dataset['variant'] = v;
		for (const el of document.querySelectorAll('[data-proto-label]')) {
			const name = NAMES[v] ?? v;
			if (el.textContent !== name) el.textContent = name;
		}
	};
	const step = (by: number) => {
		const i = KEYS.indexOf(current());
		const v = KEYS[(i + by + KEYS.length) % KEYS.length] ?? 'A';
		const url = new URL(location.href);
		url.searchParams.set('variant', v);
		history.replaceState(history.state, '', url);
		show(v);
	};
	show(current());
	// the panels are swapped by each event, so the label is set again after one
	new MutationObserver(() => show(current())).observe(document.body, {
		childList: true,
		subtree: true
	});
	document.addEventListener('click', (e) => {
		const target = e.target instanceof Element ? e.target : null;
		const by = target?.closest('[data-proto-step]')?.getAttribute('data-proto-step');
		if (by != null) step(Number(by));
		const goto = target?.closest('[data-proto-goto]')?.getAttribute('data-proto-goto');
		if (goto != null)
			document
				.getElementById(`cand-${current()}-${goto}`)
				?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		const rank = target?.closest('[data-proto-make]')?.getAttribute('data-proto-make');
		if (rank != null) {
			const note = document.querySelector<HTMLElement>('.proto-note');
			if (note === null) return;
			note.textContent = `Prototype: the real button would make candidate ${rank} a Feature on the Tracker with no Signal (as nightjar survey --create does), then open it here for you to read and give the Go.`;
			note.hidden = false;
			setTimeout(() => (note.hidden = true), 4000);
		}
	});
	document.addEventListener('keydown', (e) => {
		if (document.getElementById('panels')?.dataset['view'] !== 'survey') return;
		if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable]'))
			return;
		if (e.key === 'ArrowLeft') step(-1);
		if (e.key === 'ArrowRight') step(1);
	});
}
