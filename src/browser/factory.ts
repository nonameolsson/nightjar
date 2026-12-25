// The factory's own script. Its stream draws the page at the address the person is on, so a press, a key and the search each move the address and listen there; an event changes only what changed, and leaves the open Feature, the search, the focus and the scroll as they were. A Go that settles a Feature moves it on to the next one, with a line that says what was done (src/browser/factory-acts.ts takes the press).
(() => {
	const factory = document.getElementById('factory');
	const events = factory?.dataset.events;
	if (!factory || events === undefined) return;
	const said = document.getElementById('fy-said');
	// says it to a screen reader, whose focus is elsewhere; the same words again are heard only once the status was empty
	const say = (text: string) => {
		if (!said) return;
		if (said.textContent !== text) {
			said.textContent = text;
			return;
		}
		said.textContent = '';
		setTimeout(() => {
			if (said.textContent === '') said.textContent = text;
		}, 50);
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

	// The line over the open Feature: what the person just did, or that the open Feature left Your move by itself. It goes once the person opens another Feature, or does another thing.
	type Did = {
		action: string;
		target: string;
		before: string;
		named: string;
		after: string;
		// why its Take it back was refused
		fault?: string;
	};
	let did: Did | null = null;
	// whether the page has shown and said it yet: a thing done on the way to another Feature is told with that one
	let told = false;
	// the Features the person gave the Go to that a read of the Tracker from before it still has in Your move, so none of them opens as the next
	const settled = new Set<string>();
	// the next Feature was asked for by a settled one, so focus goes to its heading
	let arriving = false;
	const waits = (id: string) => document.getElementById(`win-${id}`)?.dataset.window === 'yours';
	const didWords = (d: Did) => d.before + d.named + d.after;
	const drawDid = (root: ParentNode, open: string | undefined, back: string | undefined) => {
		const line = root.querySelector<HTMLElement>('#fy-did');
		if (line === null) return;
		line.replaceChildren();
		line.hidden = did === null;
		if (did === null) return;
		const { action, target, before, named, after } = did;
		const link = document.createElement('a');
		link.href = `${location.pathname}?${new URLSearchParams({ feature: target }).toString()}`;
		link.dataset.go = '';
		link.textContent = named;
		const words = document.createElement('span');
		words.append(before, link, after);
		line.append(words);
		// the open Feature has the button in its own box; why a press was refused stays once a run has taken the Feature and the button is gone
		const offers =
			action === 'giveGo' && target !== open && (back ?? '').split(' ').includes(target);
		if (!offers && did.fault === undefined) return;
		const box = document.createElement('span');
		box.className = 'goact';
		if (offers) {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'act';
			button.dataset.ctake = target;
			button.dataset.cnamed = named;
			button.setAttribute('aria-label', `Take the Go back from ${named}`);
			button.textContent = TAKE_BACK.button;
			box.append(button);
		}
		const fault = document.createElement('span');
		fault.className = 'fresult';
		fault.dataset.ok = 'false';
		fault.hidden = did.fault === undefined;
		fault.textContent = did.fault ?? '';
		box.append(fault);
		line.append(box);
	};
	const tellDid = (d: Did) => {
		told = true;
		say(didWords(d));
		const line = document.getElementById('fy-did');
		const held = line?.contains(document.activeElement) === true;
		drawDid(factory, pane()?.dataset.open, document.getElementById('work')?.dataset.back);
		// a button that went with its press leaves focus on the Feature it was for
		if (held) line.querySelector('a')?.focus({ preventScroll: true });
	};

	// opens the first Feature of `order` that still waits on the person; with none left, the page says it is done
	const openNext = (order: readonly string[]) => {
		const next = order.find((id) => !settled.has(id) && waits(id));
		const query = new URLSearchParams({ group: 'yours' });
		if (next !== undefined) query.set('feature', next);
		else for (const id of settled) query.append('after', id);
		settle();
		moved = true;
		stepped = false;
		arriving = true;
		reveals = 'open';
		const to = `?${query.toString()}`;
		setAddress(to, true);
		listen(to);
	};
	const BEFORE: Readonly<Record<string, string>> = {
		giveGo: `${FLEET_DONE.giveGo ?? ''} to `,
		takeBack: `${TAKE_BACK.done} from `,
		stop: `${FLEET_DONE.stop ?? ''} `,
		takeOver: `${FLEET_DONE.takeOver ?? ''} `
	};
	const acts = factoryActs(factory, {
		say,
		press: ({ action, target, named }) => {
			// what opens next is as the list stood when the person pressed
			const from = pane();
			const order = (from?.dataset.next ?? '').split(' ').filter(Boolean);
			const settles = action === 'giveGo' && from?.dataset.open === target && waits(target);
			return (went, text) => {
				if (!went) {
					if (action === 'takeBack' && did?.action === 'giveGo' && did.target === target)
						did.fault = text;
					return;
				}
				did = { action, target, before: BEFORE[action] ?? '', named, after: '.' };
				told = false;
				if (action === 'takeBack') settled.delete(target);
				if (settles) settled.add(target);
				// a person already on their way to another Feature goes there, and is told as it opens
				if (moved || stepping !== undefined) return;
				if (settles && pane()?.dataset.open === target) openNext(order);
				else tellDid(did);
			};
		}
	});

	const controls = () =>
		Array.from(
			pane()?.querySelectorAll<HTMLElement>('a[href], button, summary, input, textarea') ?? []
		);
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

	// The line over the open Feature as the next drawing has it: gone once the person opened another Feature, and saying so where the open one left Your move with nothing pressed here
	const nextDid = (next: HTMLElement | null) => {
		const now = pane();
		if (now?.dataset.open !== next?.dataset.open) {
			if (told) did = null;
			return;
		}
		const id = now?.dataset.open ?? '';
		const waited = now?.dataset.yours !== undefined;
		const still = next?.dataset.yours !== undefined;
		if (still && did?.action === 'left') did = null;
		if (id === '' || !waited || still || settled.has(id) || acts.working(id)) return;
		const state = next?.dataset.state;
		did = {
			action: 'left',
			target: id,
			before: '',
			named: now?.dataset.name ?? id,
			after: ` no longer waits on you.${state === undefined ? '' : ` It stands in ${state}.`}`
		};
		told = false;
	};

	// what the page holds that the server does not know: the words in the field, the folds the person opened, the picks and words not yet sent, what a press said, the line of what was just done, and the spec and Tickets read for the open Feature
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
		const open = next.content.querySelector<HTMLElement>('#open');
		nextDid(open);
		drawDid(
			next.content,
			open?.dataset.open,
			next.content.querySelector<HTMLElement>('#work')?.dataset.back
		);
		const same = open?.dataset.open === pane()?.dataset.open;
		const opened = Array.from(factory.querySelectorAll<HTMLElement>('details[open][data-key]'))
			.filter((d) => same || d.closest('#open') === null)
			.map((d) => d.dataset.key);
		for (const d of next.content.querySelectorAll<HTMLElement>('details[data-key]'))
			if (opened.includes(d.dataset.key)) d.setAttribute('open', '');
		// of the Open issues to answer one is open at a time, so the one the person has open is it, and one they closed stays closed
		if (same)
			for (const d of next.content.querySelectorAll<HTMLElement>('details[name][data-key]')) {
				const now = factory.querySelector(`details[data-key="${d.dataset.key ?? ''}"]`);
				if (now !== null) d.toggleAttribute('open', now.hasAttribute('open'));
			}
		replyHold(next.content);
		callShow(next.content);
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
		acts.show();
		for (const id of settled) if (!waits(id)) settled.delete(id);
		const open = pane();
		const same = open?.dataset.open === before;
		// a field of an Open issue is found by the issue it answers, as the steps before it may have changed
		const answering = was?.closest('form[data-reply]') != null;
		if (!arriving && !(answering && replyRefocus())) focusBack(was, place, group, same);
		const news = [
			...(did !== null && !told ? [didWords(did)] : []),
			...(open !== null && !same ? [open.dataset.says ?? ''] : [])
		];
		if (news.length > 0) say(news.join(' '));
		told = true;
		if (open !== null && !same) {
			reading++;
			open.scrollTop = 0;
		}
		const finds = document.getElementById('list-name')?.textContent;
		if (on !== null && on === search() && finds !== found) say(finds ?? '');
		if (reveals !== null) reveal(reveals);
		reveals = null;
		if (arriving) document.getElementById('open-name')?.focus({ preventScroll: true });
		arriving = false;
		void readOpen();
		pin();
	};

	// the person goes somewhere themselves: no search or step of before moves the page after it
	const settle = () => {
		arriving = false;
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
		reveals = link.matches('.fy-win, .fy-row, .fy-open a') ? 'open' : 'list';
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
			arriving = false;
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
