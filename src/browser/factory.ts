// The factory's own script. Its stream draws the page at the address the person is on, so a press, a key and the search each move the address and listen there; an event changes only what changed, and leaves the open Feature, the search, the focus and the scroll as they were.
(() => {
	const factory = document.getElementById('factory');
	const events = factory?.dataset.events;
	if (!factory || events === undefined) return;
	const said = document.getElementById('fy-said');
	// says it to a screen reader, whose focus is elsewhere
	const say = (text: string) => {
		if (said) said.textContent = text;
	};
	const pane = () => document.getElementById('open');
	const search = () => {
		const field = document.getElementById('find');
		return field instanceof HTMLInputElement ? field : null;
	};
	const slotOf = (root: ParentNode) => root.querySelector<HTMLElement>('[data-read]');
	const drawnAt = () => document.getElementById('work')?.dataset.at ?? '';

	// how long a build has run and how old an answer is, counted on between events
	const tickTimes = () => {
		const now = Date.now();
		for (const t of factory.querySelectorAll<HTMLTimeElement>('time[data-since], time[data-ago]')) {
			const from = now - Date.parse(t.dataset.since ?? t.dateTime);
			if (Number.isNaN(from)) continue;
			const words = t.dataset.ago === undefined ? elapsed(from) : ago(from);
			if (t.textContent !== words) t.textContent = words;
		}
	};

	// the address the page listens at, and its stream
	let at = drawnAt();
	let stream: EventSource | null = null;
	// what the person did last, until the drawing it asked for arrives: a press shows what it opened, a step leaves the Tracker alone until it rests
	let reveals: 'open' | 'list' | null = null;
	let stepped = false;
	// an address the person moved to brings its own search words; any other drawing leaves the field as it is typed in
	let moved = false;
	let finding: ReturnType<typeof setTimeout> | undefined;
	let stepping: ReturnType<typeof setTimeout> | undefined;

	const setAddress = (query: string, push = false) => {
		const url = location.pathname + query + (push ? '' : location.hash);
		if (push) history.pushState(null, '', url);
		else history.replaceState(null, '', url);
	};
	const listen = (query: string) => {
		at = query;
		stream?.close();
		stream = new EventSource(events + query);
		stream.onmessage = (e: MessageEvent<string>) => {
			const drawn: unknown = JSON.parse(e.data);
			if (typeof drawn === 'string') draw(drawn);
		};
	};
	// an address that left something open to the page (which Feature opens first) is made to name it, so an event, a reload and Back all keep it
	const pin = () => {
		const drawn = drawnAt();
		if (location.search !== drawn) setAddress(drawn);
		if (stream === null || drawn !== at) listen(drawn);
	};

	const controls = () =>
		Array.from(pane()?.querySelectorAll<HTMLElement>('a[href], button, summary') ?? []);
	// The focus after a drawing: the same element wherever it went, else the control in its place in the same open Feature. A window gone from the wall leaves it on its group's name, a row gone from the list on the list.
	const focusBack = (
		was: Element | null,
		place: number,
		group: string | undefined,
		same: boolean
	) => {
		if (was === null || (was.isConnected && was === document.activeElement)) return;
		const back =
			(was.id === '' ? null : document.getElementById(was.id)) ??
			(place >= 0
				? ((same ? controls()[place] : undefined) ?? pane())
				: was.id.startsWith('row-')
					? document.getElementById('list')
					: group === undefined
						? null
						: document.getElementById(`name-${group}`));
		if (back !== null && back !== document.activeElement) back.focus({ preventScroll: true });
	};

	// what the page holds that the server does not know: the words in the field, the folds the person opened, and the spec and Tickets read for the open Feature
	const withKept = (markup: string): string => {
		const next = document.createElement('template');
		next.innerHTML = markup;
		const field = search();
		if (field !== null && !moved && (finding !== undefined || field === document.activeElement))
			next.content.querySelector('#find')?.setAttribute('value', field.value);
		const read = slotOf(factory);
		const slot = slotOf(next.content);
		if (read !== null && slot !== null && read.dataset.read === slot.dataset.read)
			slot.innerHTML = read.innerHTML;
		const same =
			next.content.querySelector<HTMLElement>('#open')?.dataset.open === pane()?.dataset.open;
		const opened = Array.from(factory.querySelectorAll<HTMLElement>('details[open][data-key]'))
			.filter((d) => same || d.closest('#open') === null)
			.map((d) => d.dataset.key);
		for (const d of next.content.querySelectorAll<HTMLElement>('details[data-key]'))
			if (opened.includes(d.dataset.key)) d.setAttribute('open', '');
		return next.innerHTML;
	};

	const phone = matchMedia('(max-width: 760px)');
	// brings what a press opened into sight where the wall fills the screen; a phone has it alone, so focus goes there too
	const reveal = (what: 'open' | 'list') => {
		const el = document.getElementById(what);
		if (el === null) return;
		if (!phone.matches && el.getBoundingClientRect().top <= innerHeight - 240) return;
		el.scrollIntoView({ block: 'start' });
		if (phone.matches) el.focus({ preventScroll: true });
	};

	// counts the reads, so the answer for a Feature since left is dropped
	let reading = 0;
	const REST_MS = 350;
	const rest = () =>
		new Promise<void>((done) => {
			setTimeout(done, REST_MS);
		});
	const fault = (text: string): string => {
		const p = document.createElement('p');
		p.className = 'fault';
		p.setAttribute('role', 'alert');
		p.textContent = text;
		return p.outerHTML;
	};
	// Reads the open Feature's spec and Tickets from the Tracker into its slot, once for each time it opens. Its Tickets show at once.
	const readOpen = async () => {
		const slot = slotOf(factory);
		const id = slot?.dataset.read;
		if (!slot || id === undefined || slot.innerHTML !== '') return;
		const n = ++reading;
		swapIn(slot, '<p class="empty">Loading its spec and Tickets from the Tracker</p>');
		if (stepped) await rest();
		if (n !== reading) return;
		let answer: string;
		try {
			const got = await fetch(FEATURE_PATH + '?id=' + encodeURIComponent(id), {
				cache: 'no-store'
			});
			answer = await got.text();
		} catch {
			answer = fault(`could not reach nightjar ui to read ${id}; is it still running?`);
		}
		const into = slotOf(factory);
		if (n !== reading || into === null) return;
		swapIn(into, answer);
		const tickets = into.querySelector<HTMLDetailsElement>('details[data-key="fold-tickets"]');
		if (tickets) tickets.open = true;
	};

	const draw = (markup: string) => {
		const on = document.activeElement;
		const was = on !== null && factory.contains(on) ? on : null;
		const place = was === null ? -1 : controls().findIndex((c) => c === was);
		const group = was?.closest<HTMLElement>('[data-group]')?.dataset.group;
		const before = pane()?.dataset.open;
		const found = document.getElementById('list-name')?.textContent;
		swapIn(factory, withKept(markup));
		moved = false;
		tickTimes();
		const open = pane();
		const same = open?.dataset.open === before;
		focusBack(was, place, group, same);
		if (open !== null && !same) {
			reading++;
			open.scrollTop = 0;
			say(`${open.dataset.name ?? ''} is open`);
		}
		const finds = document.getElementById('list-name')?.textContent;
		if (on !== null && on === search() && finds !== found) say(finds ?? '');
		if (reveals !== null) reveal(reveals);
		reveals = null;
		void readOpen();
		pin();
	};

	const settle = () => {
		clearTimeout(finding);
		clearTimeout(stepping);
		finding = undefined;
		stepping = undefined;
	};
	factory.addEventListener('click', (e) => {
		const link =
			e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[data-go]') : null;
		// a press that asks for a tab or a window of its own is the browser's
		if (!link || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		settle();
		moved = true;
		stepped = false;
		reveals = link.matches('.fy-win, .fy-row') ? 'open' : 'list';
		if (link.search !== location.search) setAddress(link.search, true);
		listen(link.search);
	});
	addEventListener('popstate', () => {
		// a link within the page (the skip link) moves the address too, and asks for no other drawing
		if (location.search === at) return;
		settle();
		moved = true;
		stepped = false;
		listen(location.search);
	});

	factory.addEventListener('submit', (e) => e.preventDefault());
	const FIND_MS = 150;
	factory.addEventListener('input', (e) => {
		const field = search();
		if (field === null || e.target !== field) return;
		clearTimeout(finding);
		finding = setTimeout(() => {
			finding = undefined;
			const query = new URLSearchParams(at);
			if (field.value.trim() === '') query.delete('find');
			else query.set('find', field.value.trim());
			const next = `?${query.toString()}`;
			setAddress(next);
			listen(next);
		}, FIND_MS);
	});

	const STEP_MS = 120;
	const STEPS: Readonly<Record<string, 1 | -1>> = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 };
	// marks the row a step came to and its window at once; the drawing that opens it follows when the keys rest
	const mark = (row: HTMLAnchorElement) => {
		for (const el of factory.querySelectorAll('.fy-row[aria-current], .fy-win[aria-current]'))
			el.removeAttribute('aria-current');
		row.setAttribute('aria-current', 'true');
		document.getElementById(row.id.replace(/^row-/, 'win-'))?.setAttribute('aria-current', 'true');
	};
	document.addEventListener('keydown', (e) => {
		const by = STEPS[e.key];
		if (by === undefined || e.defaultPrevented) return;
		if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
		const on = e.target instanceof Element ? e.target : null;
		if (on?.closest('input, textarea, select, [contenteditable]')) return;
		// inside the open Feature the arrows scroll it, as they do in any box that scrolls
		if (e.key.startsWith('Arrow') && on?.closest('#open, #fy-pages')) return;
		const rows = Array.from(factory.querySelectorAll<HTMLAnchorElement>('a.fy-row'));
		if (rows.length === 0) return;
		e.preventDefault();
		const focused = rows.findIndex((r) => r === document.activeElement);
		const here = focused === -1 ? rows.findIndex((r) => r.hasAttribute('aria-current')) : focused;
		const row = here === -1 ? rows[by === 1 ? 0 : rows.length - 1] : rows[here + by];
		if (row === undefined) return;
		mark(row);
		row.focus();
		clearTimeout(stepping);
		stepping = setTimeout(() => {
			stepping = undefined;
			stepped = true;
			setAddress(row.search);
			listen(row.search);
		}, STEP_MS);
	});

	tickTimes();
	setInterval(tickTimes, 1000);
	pin();
	void readOpen();
})();
