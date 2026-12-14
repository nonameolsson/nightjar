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
		// the banner is drawn again, its folds as the person left them: the page's actions script (src/browser/session-actions.ts) puts back a press waiting for its second and what the last one said, and its reply script (src/browser/reply.ts) what the person picked and typed, and may open the next issue to answer
		if (typeof CustomEvent === 'function') panels.dispatchEvent(new CustomEvent('head-drawn'));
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
