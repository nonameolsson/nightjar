(() => {
	let keyOpen = true;
	try {
		const kept = localStorage.getItem('nightjar-key');
		if (kept === 'open' || kept === 'shut') keyOpen = kept === 'open';
		else localStorage.setItem('nightjar-key', 'shut');
	} catch {}
	const keys = () => Array.from(document.querySelectorAll<HTMLDetailsElement>('details.key'));
	const applyKey = () => {
		for (const d of keys()) if (d.open !== keyOpen) d.open = keyOpen;
	};
	if (document.addEventListener)
		document.addEventListener(
			'toggle',
			(e) => {
				const d = e.target as HTMLDetailsElement | null;
				if (!d || !d.matches || !d.matches('details.key') || d.open === keyOpen) return;
				keyOpen = d.open;
				try {
					localStorage.setItem('nightjar-key', keyOpen ? 'open' : 'shut');
				} catch {}
				applyKey();
			},
			true
		);
	applyKey();
	// a live swap brings the Key again as the server draws it
	const panels = document.getElementById ? document.getElementById('panels') : null;
	if (panels && typeof MutationObserver === 'function')
		new MutationObserver(applyKey).observe(panels, { childList: true });
})();
