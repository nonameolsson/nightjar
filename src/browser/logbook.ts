const panels = document.getElementById('panels') as HTMLElement;
// the running Session's time, from when its step began
function tick() {
	const now = Date.now();
	for (const t of panels.querySelectorAll<HTMLElement>('time[data-since]'))
		t.textContent = elapsed(now - Date.parse(t.dataset.since as string));
}
new EventSource(panels.dataset.events as string).onmessage = (e: MessageEvent<string>) => {
	const opened = Array.from(panels.querySelectorAll<HTMLElement>('details[open]')).map(
		(d) => d.dataset.key
	);
	const was = document.activeElement as HTMLElement | null;
	const href = was && was.tagName === 'A' ? was.getAttribute('href') : null;
	const fold =
		was && was.tagName === 'SUMMARY' && was.parentNode
			? (was.parentNode as HTMLElement).dataset.key
			: null;
	const mapX = panels.querySelector('.wf-map')?.scrollLeft;
	swapIn(panels, JSON.parse(e.data) as string);
	if (typeof mapRestore === 'function') mapRestore(mapX);
	for (const d of panels.querySelectorAll<HTMLDetailsElement>('details[data-key]'))
		if (opened.includes(d.dataset.key)) d.open = true;
	const back = href
		? Array.from(panels.querySelectorAll<HTMLElement>('a[href]')).find(
				(a) => a.getAttribute('href') === href
			)
		: fold
			? Array.from(panels.querySelectorAll<HTMLElement>('details[data-key]'))
					.find((d) => d.dataset.key === fold)
					?.querySelector('summary')
			: null;
	if (back) back.focus();
	tick();
};
tick();
setInterval(tick, 1000);
