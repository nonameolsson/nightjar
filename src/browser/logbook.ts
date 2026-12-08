// a page without the element gets a detached stand-in, so the rest of the script still runs
const panels = document.getElementById('panels') ?? document.createElement('div');
// the running Session's time, from when its step began
function tick() {
	const now = Date.now();
	for (const t of panels.querySelectorAll<HTMLElement>('time[data-since]')) {
		const since = t.dataset.since;
		if (since !== undefined) t.textContent = elapsed(now - Date.parse(since));
	}
}
const events = panels.dataset.events;
if (events !== undefined)
	new EventSource(events).onmessage = (e: MessageEvent<string>) => {
		const drawn: unknown = JSON.parse(e.data);
		if (typeof drawn !== 'string') return;
		const opened = Array.from(panels.querySelectorAll<HTMLElement>('details[open]')).map(
			(d) => d.dataset.key
		);
		const was = document.activeElement;
		const href = was && was.tagName === 'A' ? was.getAttribute('href') : null;
		const fold =
			was && was.tagName === 'SUMMARY' && was.parentNode instanceof HTMLElement
				? was.parentNode.dataset.key
				: null;
		const mapX = panels.querySelector('.wf-map')?.scrollLeft;
		swapIn(panels, drawn);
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
