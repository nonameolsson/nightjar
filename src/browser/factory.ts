// The factory's own script: each event of its stream brings what stands in the page's <main> again, so a Feature that changes Standing moves on the wall, and the element the person was on keeps focus wherever it went.
const factory = document.getElementById('factory') ?? document.createElement('main');
// how old the Tracker's last answer is, counted on between events
function tickAges() {
	const now = Date.now();
	for (const t of factory.querySelectorAll<HTMLTimeElement>('time[data-ago]'))
		t.textContent = ago(now - Date.parse(t.dateTime));
}
const factoryEvents = factory.dataset.events;
if (factoryEvents !== undefined)
	new EventSource(factoryEvents).onmessage = (e: MessageEvent<string>) => {
		const drawn: unknown = JSON.parse(e.data);
		if (typeof drawn !== 'string') return;
		const at = document.activeElement;
		const was = at !== null && factory.contains(at) ? at : null;
		const group = was?.closest<HTMLElement>('[data-group]')?.dataset.group;
		const opened = Array.from(factory.querySelectorAll<HTMLElement>('details[open]')).map(
			(d) => d.dataset.key
		);
		swapIn(factory, drawn);
		for (const d of factory.querySelectorAll<HTMLDetailsElement>('details[data-key]'))
			if (opened.includes(d.dataset.key)) d.open = true;
		tickAges();
		if (was === null || was.id === '') return;
		// a window past its group's twelfth, or gone from the wall, leaves focus on its group's name
		const back =
			document.getElementById(was.id) ??
			(group === undefined ? null : document.getElementById(`name-${group}`));
		if (back !== null && back !== document.activeElement) back.focus({ preventScroll: true });
	};
tickAges();
setInterval(tickAges, 30_000);
