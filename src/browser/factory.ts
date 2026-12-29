// The factory's own script. Its stream draws the page at the address the person is on, so a press, a key and the search each move the address and listen there; an event changes only what changed, and leaves the open Feature, the search, the focus and the scroll as they were. A phone shows the list and the open Feature each on a screen of its own, and its Back leads from one to the other. A Go that settles a Feature moves it on to the next one, with a line that says what was done (src/browser/factory-acts.ts takes the press).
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

	const phone = matchMedia('(max-width: 760px)');
	// a phone has a quiet group's windows and its "and N more" off the wall (factory.css), so none of them can take the focus
	const offWall = (el: Element) =>
		phone.matches && el.matches('[data-quiet] .fy-win, [data-quiet] .fy-more');
	const nameOver = (el: Element) =>
		document.getElementById(`name-${el.closest<HTMLElement>('[data-group]')?.dataset.group ?? ''}`);
	// What this entry of the browser's history is to a phone, which shows the list and the open Feature each on a screen of its own: `list`, the wall and the list, whose address names no Feature; `over`, a Feature with that list one step back; null, a Feature with none. `session`, at every width, is a Session with the tab it was opened from one step back. It is kept in the entry, so a reload and a turn of the phone find it again. A wider window shows both, and only keeps it.
	type Seat = 'list' | 'over' | 'session' | null;
	const opensOne = (query: string) => {
		const asked = new URLSearchParams(query);
		return asked.has('feature') || asked.has('after');
	};
	const seatOf = (): Seat => {
		const kept: unknown = history.state;
		if (kept === 'list' || kept === 'over' || kept === 'session') return kept;
		return phone.matches && !opensOne(location.search) ? 'list' : null;
	};
	let seat = seatOf();
	const listAlone = () => phone.matches && seat === 'list';
	// an address of these values, in the order the server writes one
	const addressOf = (valueOf: (key: string) => string | null | undefined) => {
		const to = new URLSearchParams();
		for (const key of ['group', 'feature', 'repo', 'tab', 'part', 'session', 'line', 'find']) {
			const value = valueOf(key);
			if (value) to.set(key, value);
		}
		const words = to.toString();
		return words === '' ? '' : `?${words}`;
	};
	// The line of the open Session that is chosen. The address the browser shows names it, and the one the page listens at (`at`) does not: the server draws every line, so choosing one asks for no drawing.
	const lineOf = (query: string) =>
		/^(?:passage|call)-\d+$/.exec(new URLSearchParams(query).get('line') ?? '')?.[0] ?? null;
	const lineless = (query: string) => {
		const from = new URLSearchParams(query);
		return from.has('line') ? addressOf((key) => (key === 'line' ? null : from.get(key))) : query;
	};
	let line = lineOf(location.search);
	const sessionOf = (query: string) => new URLSearchParams(query).get('session');
	// the same address with this Session open in the Feature, or none
	const withSession = (query: string, session: string | null) => {
		const from = new URLSearchParams(query);
		return addressOf((key) => (key === 'session' ? session : from.get(key)));
	};
	// the repo the address names with this Feature, where it is built in another than the page's own
	const repoOf = (feature: string | undefined) => {
		const now = new URLSearchParams(at);
		return now.get('feature') === feature ? now.get('repo') : null;
	};
	// the same list with this Feature open, or none; the Feature on the page keeps its tab
	const withFeature = (query: string, feature?: string) => {
		const from = new URLSearchParams(query);
		const now = new URLSearchParams(at);
		const kept = feature !== undefined && now.get('feature') === feature;
		return addressOf((key) => {
			if (key === 'feature') return feature;
			if (key === 'repo') return repoOf(feature);
			if (key === 'tab' || key === 'part') return kept ? now.get(key) : null;
			if (key === 'session' || key === 'line') return null;
			return from.get(key);
		});
	};
	// the same address with this part open on the Map, or none
	const withPart = (query: string, part: string | null) => {
		const from = new URLSearchParams(query);
		return addressOf((key) => (key === 'part' ? part : from.get(key)));
	};
	const shownAs = (query: string) => {
		if (listAlone()) return withFeature(query);
		if (line === null || sessionOf(query) === null) return query;
		const from = new URLSearchParams(query);
		return addressOf((key) => (key === 'line' ? line : from.get(key)));
	};

	// the open Feature's tabs, and the one that is open
	const tabRow = () => document.getElementById('tabs');
	const openTab = () =>
		tabRow()?.querySelector<HTMLAnchorElement>('[role="tab"][aria-selected="true"]') ?? null;
	const partOf = (query: string) => new URLSearchParams(query).get('part');
	// where the drawing of an open tab leaves the person who went there by a link: at the place in it the address names, or at the tab's start; an event moves nobody
	let lands = false;
	// the tab was opened by an arrow, and the next arrow takes its place in the browser's history
	let roving = false;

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
		const url = location.pathname + shownAs(query) + (push ? '' : location.hash);
		if (push) history.pushState(seat, '', url);
		else history.replaceState(seat, '', url);
	};
	// The address the page goes to by a step back in the browser's history, until it is there: the entry it leaves keeps its own address, and the one before takes this one.
	let leaving: string | null = null;
	const stepBack = (to: string) => {
		leaving = to;
		history.back();
	};
	// the entry's address, and what it is to a phone, made to say where the page is
	const rename = (to = at) => {
		if (leaving !== null) return;
		if (location.search !== shownAs(to) || history.state !== seat) setAddress(to);
	};
	// a Feature a phone shows with no list under it, as it was opened at its own address or in a wider window, gets one, so the phone's Back leads there
	const seatOver = () => {
		if (!phone.matches || seat !== null) return;
		seat = 'list';
		if (!opensOne(at)) return;
		setAddress(at);
		seat = 'over';
		setAddress(withSession(at, null), true);
		// a Session has its Feature under it too
		if (sessionOf(at) === null) return;
		seat = 'session';
		setAddress(at, true);
	};
	// How long a stream that failed may stay silent before the head says that the page lost `nightjar ui`, and to a screen reader once. The line outlives a press, which asks for another stream, and goes at the next message of any.
	const LOST_MS = 2000;
	let heard = new Date();
	let silence: ReturnType<typeof setTimeout> | undefined;
	const lose = () => {
		const line = document.getElementById('fy-lost');
		if (line === null) return;
		const time = line.querySelector('time');
		time?.setAttribute('datetime', heard.toISOString());
		if (time) time.textContent = clock(heard.toISOString());
		line.hidden = false;
		say(line.textContent);
	};
	const hear = () => {
		heard = new Date();
		clearTimeout(silence);
		silence = undefined;
		const line = document.getElementById('fy-lost');
		if (line === null || line.hidden) return;
		line.hidden = true;
		if (said?.textContent === line.textContent) said.textContent = '';
	};
	const listen = (query: string) => {
		at = query;
		stream?.close();
		const source = new EventSource(events + query);
		stream = source;
		source.onmessage = (e: MessageEvent<string>) => {
			hear();
			const drawn: unknown = JSON.parse(e.data);
			if (typeof drawn === 'string') draw(drawn, null);
			// with a Session open an event brings the page, the Session or both, each only where it changed
			else if (
				typeof drawn === 'object' &&
				drawn !== null &&
				'main' in drawn &&
				'session' in drawn
			) {
				if (typeof drawn.main === 'string') draw(drawn.main, drawn.session);
				else if (drawn.session !== null) session.take(drawn.session);
			}
		};
		source.onerror = () => {
			silence ??= setTimeout(lose, LOST_MS);
			// the browser asks again by itself, but not after an answer that is no stream, as a proxy before a stopped `nightjar ui` gives
			if (source.readyState !== EventSource.CLOSED) return;
			setTimeout(() => {
				if (stream === source) listen(at);
			}, LOST_MS);
		};
	};
	// The Map of the open Feature, run by the Logbook page's own scripts: `map` for the part that is open, the Table and what a press does (src/browser/map.ts), `mapIn` for the panel it is drawn in and its motion there (src/browser/logbook.ts). A closed tab is not drawn, so `map` outlives its panel until another Feature opens, and `mapX` is how far it was scrolled.
	let map: MapPart | null = null;
	let mapIn: { readonly panel: HTMLElement; readonly live: LivePart } | null = null;
	let mapX: number | undefined;
	let mapMoved = () => {};
	const mapPanel = () => document.getElementById('panel-map');
	// whether the address is still the drawn Map's: a person who just pressed another tab or Feature has left it
	const onMap = () => {
		const now = new URLSearchParams(at);
		return now.get('tab') === 'map' && now.get('feature') === pane()?.dataset.open;
	};
	const mapAddress: PartAddress = {
		named: () => (onMap() ? partOf(at) : null) ?? '',
		name: (name) => {
			if (!onMap()) return;
			const query = withPart(at, name === 'map' ? null : name);
			setAddress(query);
			listen(query);
		},
		follow: (moved) => {
			mapMoved = moved;
		}
	};
	// after a drawing: the Map as the person left it, with the part open that the address names
	const showMap = () => {
		const panel = mapPanel();
		const opened = panel !== (mapIn?.panel ?? null);
		if (opened) {
			mapIn?.live.stop();
			mapIn = panel === null ? null : { panel, live: startLive(panel, () => map ?? {}) };
		}
		if (panel === null) return;
		if (map === null) {
			map = startMap(factory, mapAddress);
			return;
		}
		const goes = mapAddress.named() !== (map.chosen() ?? '');
		if (goes) map.mapShut();
		if (opened) map.mapRestore(mapX);
		if (goes) mapMoved();
	};
	// nothing of one Feature's Map shows in the next one's
	const leaveMap = () => {
		map?.stop();
		mapIn?.live.stop();
		map = null;
		mapIn = null;
		mapX = undefined;
	};
	// The open Session, run by the Session page's own scripts (src/browser/factory-session.ts)
	const session = factorySession({
		line: () => line,
		name: (chosen) => {
			line = chosen;
			rename();
		},
		say
	});
	const sessionPlace = () => document.getElementById('session');
	// The tab a Session was opened from as the person left it: its folds, the page's scroll, and which of its links to that Session was pressed. The way back brings them again, from however many Sessions further.
	interface Came {
		readonly feature: string | undefined;
		readonly tab: string | undefined;
		readonly folds: ReadonlyMap<string, boolean>;
		readonly top: number;
		readonly to: string;
		readonly nth: number;
	}
	let came: Came | null = null;
	const linksTo = (id: string) =>
		Array.from(
			pane()?.querySelectorAll<HTMLElement | SVGElement>(
				`.lb-body [data-session="${CSS.escape(id)}"]`
			) ?? []
		);
	const leaveTab = (to: string, by?: Element): Came => ({
		feature: pane()?.dataset.open,
		tab: openTab()?.id,
		folds: new Map(
			Array.from(pane()?.querySelectorAll<HTMLDetailsElement>('details[data-key]') ?? []).map(
				(d) => [d.dataset.key ?? '', d.open]
			)
		),
		top: scrollY,
		to,
		nth: Math.max(
			0,
			linksTo(to).findIndex((l) => l === by)
		)
	});
	// a Session that opens has the open Feature at the top of the window and its heading in focus; one a run is writing goes on to its end
	const showSession = (place: HTMLElement, event: unknown) => {
		if (phone.matches) scrollTo(0, 0);
		else pane()?.scrollIntoView({ block: 'start' });
		session.start(place, event);
		document.getElementById('session-name')?.focus({ preventScroll: true });
	};
	// back in the tab, the focus is on the link that opened the Session, or on the tab where that link is gone or the page never had it
	const showTabAgain = (from: Came | null) => {
		if (from !== null) scrollTo(0, from.top);
		const link = from === null ? undefined : (linksTo(from.to)[from.nth] ?? linksTo(from.to)[0]);
		const to = link ?? openTab();
		to?.focus({ preventScroll: true });
		if (from === null) to?.scrollIntoView({ block: 'nearest' });
	};
	// an address that left something open to the page (which Feature opens first) is made to name it, so an event, a reload and Back all keep it
	const pin = () => {
		const drawn = drawnAt();
		if (stream === null || drawn !== at) listen(drawn);
		rename();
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
	// the Feature that opens next was asked for by a settled one or by the keyboard, so focus goes to its heading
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
		link.href =
			location.pathname +
			addressOf((key) => (key === 'feature' ? target : key === 'repo' ? repoOf(target) : null));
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
		goTo(to);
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
				// a person already on their way to another Feature goes there, and is told as it opens; one back on a phone's list stays there
				if (moved || stepping !== undefined) return;
				if (settles && pane()?.dataset.open === target && !listAlone()) openNext(order);
				else tellDid(did);
			};
		}
	});

	const controls = () =>
		Array.from(
			pane()?.querySelectorAll<HTMLElement>('a[href], button, summary, input, textarea') ?? []
		);
	// The focus after a drawing: the same element wherever it went, else the control in its place in the same open Feature. A window gone from the wall leaves it on its group's name, one that moved to a group a phone shows as a count on that group's name, a row gone from the list on the list.
	const focusBack = (
		was: Element | null,
		place: number,
		group: string | undefined,
		same: boolean
	) => {
		if (was === null) return;
		// a link on the Map has its focus back already (`startLive`)
		const held = document.activeElement;
		if (held !== was && held !== null && mapPanel()?.contains(held) === true) return;
		const fold = was.matches('summary') ? was.parentElement?.dataset.key : undefined;
		// a round or a fix on the Map, which has no id of its own
		const opens = was.matches('g, button') ? was.getAttribute('data-open') : null;
		const now =
			fold !== undefined && same
				? (Array.from(factory.querySelectorAll<HTMLElement>('details[data-key]'))
						.find((d) => d.dataset.key === fold)
						?.querySelector<HTMLElement>('summary') ?? null)
				: opens !== null && same
					? (mapPanel()?.querySelector<HTMLElement>(
							`${was.localName}[data-open="${CSS.escape(opens)}"]`
						) ?? null)
					: was.id === ''
						? null
						: document.getElementById(was.id);
		if (now !== null && offWall(now)) {
			nameOver(now)?.focus({ preventScroll: true });
			return;
		}
		if (was.isConnected && was === document.activeElement) return;
		const back =
			now ??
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
			after: ` no longer waits on you.${state === undefined ? '' : ` ${itIs(state)}`}`
		};
		told = false;
	};
	// where it stands, as a sentence, from the words its window says (src/ui-wall.ts)
	const itIs = (state: string) => {
		const more = (name: string) => state.slice(name.length);
		if (state === 'Merged') return 'It merged.';
		if (state.startsWith('Shelf')) return 'It is on the Shelf, with no Go yet.';
		if (state.startsWith('Queue')) return `It is in the Queue${more('Queue')}.`;
		if (state.startsWith('Building')) return `It is building${more('Building')}.`;
		if (state.startsWith('Pull request')) return 'Its pull request waits to be read.';
		return `It stands in ${state}.`;
	};

	// The tab says how many Features need the person, in its title and as a dot on its icon, as today's page's does
	let iconWas = '';
	const applyTab = () => {
		const waiting = Number(document.getElementById('work')?.dataset.moves) || 0;
		const repo = document.querySelector('.fy-repo')?.textContent ?? '';
		// what is open goes after the count, so two bookmarks, or two entries of the history, do not read alike; a phone's list has nothing open
		const what = listAlone() ? '' : (document.getElementById('open')?.dataset.title ?? '');
		const title = tabTitle(waiting, repo);
		const count = waiting > 0 ? `(${String(waiting)}) ` : '';
		document.title = what === '' ? title : `${count}${what} · ${title.slice(count.length)}`;
		const token = (name: string) =>
			getComputedStyle(document.documentElement).getPropertyValue(name).trim();
		const href = tabIcon(token('--ink'), token('--bg'), token('--ask'), waiting > 0);
		if (href === iconWas) return;
		iconWas = href;
		let icon = document.getElementById('icon');
		if (!(icon instanceof HTMLLinkElement)) {
			icon = document.createElement('link');
			icon.id = 'icon';
			icon.setAttribute('rel', 'icon');
			document.head.append(icon);
		}
		icon.setAttribute('href', href);
	};
	matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTab);
	document.documentElement.addEventListener('nightjar-theme', applyTab);

	// Where the title of the window under the pointer or the keyboard stands: under it, inside the wall's gutters. It is kept on <main>, which no event draws again.
	const caption = (e: Event) => {
		const win = e.target instanceof Element ? e.target.closest('.fy-win') : null;
		const cap = win?.querySelector<HTMLElement>('.fy-cap');
		const wall = win?.closest<HTMLElement>('.fy-wall');
		if (!win || !cap || !wall) return;
		const outer = wall.getBoundingClientRect();
		const box = win.getBoundingClientRect();
		const gut = parseFloat(getComputedStyle(wall).paddingLeft) || 0;
		const left = Math.min(box.left - outer.left, outer.width - gut - cap.offsetWidth);
		factory.style.setProperty('--cap-left', `${String(Math.max(gut, left))}px`);
		factory.style.setProperty('--cap-top', `${String(box.bottom - outer.top + 4)}px`);
		factory.style.setProperty('--cap-bottom', 'auto');
	};
	factory.addEventListener('pointerover', caption);
	factory.addEventListener('focusin', caption);

	// what the page holds that the server does not know: the words in the field, the folds the person opened, the picks and words not yet sent, what a press said, the line of what was just done, and the spec and Tickets read for the open Feature
	const withKept = (markup: string): HTMLTemplateElement => {
		const next = document.createElement('template');
		next.innerHTML = markup;
		const field = search();
		if (field !== null && !moved && (finding !== undefined || field === document.activeElement))
			next.content.querySelector('#find')?.setAttribute('value', field.value);
		const read = slotOf(factory);
		const slot = slotOf(next.content);
		// the tab they stand in may be closed now, and is not read again when it opens
		if (read !== null && spec !== null && read.dataset.read === spec.id)
			spec = { id: spec.id, html: read.innerHTML };
		if (slot !== null) {
			if (read !== null && read.dataset.read === slot.dataset.read) slot.innerHTML = read.innerHTML;
			else if (spec !== null && spec.id === slot.dataset.read) slot.innerHTML = spec.html;
		}
		// the place a link led to holds the focus, which nothing else in its markup says
		const placed = document.activeElement;
		if (placed !== null && placed.id !== '' && placed.id === partOf(at))
			next.content.querySelector(`#${CSS.escape(placed.id)}`)?.setAttribute('tabindex', '-1');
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
		// a press on the Map asks for a drawing at once, which cuts short neither the entrance of the part it opened nor what a screen reader is told of it
		const part = same ? mapPanel()?.querySelector('.wf-box:not([hidden])') : null;
		const again = part ? next.content.querySelector(`#${CSS.escape(part.id)}`) : null;
		const showing = next.content.querySelector('[data-map-said]');
		if (part && again && showing) {
			again.className = part.className;
			again.removeAttribute('hidden');
			showing.textContent = mapPanel()?.querySelector('[data-map-said]')?.textContent ?? '';
		}
		replyHold(next.content);
		callShow(next.content);
		return next;
	};

	// how much of the tab beside the open one stays in the row's sight, so a row that goes on looks cut off there and not at its end
	const PEEK = 28;
	// Brings the open tab into its row's sight, which scrolls sideways inside itself on a phone, and never moves the page
	const showTab = () => {
		const row = tabRow();
		const tab = openTab();
		if (row === null || tab === null) return;
		const outer = row.getBoundingClientRect();
		const box = tab.getBoundingClientRect();
		const before = box.left - PEEK - outer.left;
		const after = box.right + PEEK - outer.right;
		if (before < 0) row.scrollLeft += before;
		else if (after > 0) row.scrollLeft += after;
		tabEdge();
	};
	// whether the row runs on past its left or right edge, which fades it on that side
	const tabEdge = () => {
		const row = tabRow();
		if (row === null) return;
		row.classList.toggle('fy-cut-left', row.scrollLeft > 1);
		row.classList.toggle('fy-cut-right', row.scrollWidth - 1 > row.scrollLeft + row.clientWidth);
	};
	factory.addEventListener(
		'scroll',
		(e) => {
			if (e.target === tabRow()) tabEdge();
		},
		true
	);
	// how far under the window's top the row over an open Session reaches, so what is gone to stands clear of it (factory.css); it takes as many lines as its words need
	const sizeBar = () => {
		const height = factory.querySelector<HTMLElement>('.fy-sbar')?.offsetHeight ?? 0;
		if (height > 0) factory.style.setProperty('--fy-sbar', `${String(height + 8)}px`);
	};
	// Goes to the place the address names in the open tab, with its fold open, or else to the tab's start
	const land = () => {
		lands = false;
		const name = partOf(at);
		const found = name === null ? null : document.getElementById(name);
		const place = found !== null && pane()?.contains(found) === true ? found : null;
		if (place === null) {
			tabRow()?.scrollIntoView({ block: 'nearest' });
			pane()?.querySelector<HTMLElement>('[role="tabpanel"]')?.focus({ preventScroll: true });
			return;
		}
		const fold = place.matches('details') ? place : place.querySelector('details');
		if (name === 'red-check') fold?.setAttribute('open', '');
		if (!place.hasAttribute('tabindex')) place.setAttribute('tabindex', '-1');
		// a part opens under the Map, which stays in sight over it where both fit
		const under = place.matches('.wf-box') && place.offsetHeight <= innerHeight;
		place.scrollIntoView({ block: under ? 'nearest' : 'start' });
		place.focus({ preventScroll: true });
	};

	// how much of the open Feature, or of the list, must stand over the window's foot for a press to leave the wall where it is: room for its heading and the line under it
	const IN_SIGHT = 160;
	// brings what a press opened into sight where the wall fills the screen; a phone has it alone, so focus goes there too
	const reveal = (what: 'open' | 'list') => {
		const el = document.getElementById(what);
		if (el === null || (what === 'open' && listAlone())) return;
		if (!phone.matches && el.getBoundingClientRect().top <= innerHeight - IN_SIGHT) return;
		// a phone's screen starts at its top, with the bar and the way back in sight
		if (phone.matches && what === 'open') scrollTo(0, 0);
		else el.scrollIntoView({ block: 'start' });
		if (phone.matches) el.focus({ preventScroll: true });
	};

	// where a phone's list was scrolled to as a Feature opened over it, and the window or row that was pressed
	let listTop = 0;
	let pressed = { id: '', feature: '' };
	// Which of its two screens a phone shows (factory.css). A Feature starts at its top; the list comes back where it was, with focus on what opened the Feature, or on the row of the one a Go went on to. `still`: the window changed and the person went nowhere, so nothing scrolls and focus stays.
	const showScreen = (still = false) => {
		const screen = seat === 'list' ? 'list' : 'open';
		const before = factory.dataset.screen;
		if (screen === before) return;
		const moves = phone.matches && before !== undefined && !still;
		if (moves && screen === 'open') listTop = scrollY;
		factory.dataset.screen = screen;
		applyTab();
		if (!moves) return;
		if (screen === 'open') {
			reveal('open');
			// a row of tabs that was off the screen has no place it was scrolled to
			showTab();
			void readOpen();
			return;
		}
		const open = pane()?.dataset.open ?? '';
		const from = pressed.feature === open ? document.getElementById(pressed.id) : null;
		const row = document.getElementById(`row-${open}`);
		// its window may have moved to a group this phone shows as a count
		const back = from !== null && offWall(from) ? (row ?? nameOver(from)) : (from ?? row);
		scrollTo(0, listTop);
		(back ?? document.getElementById('list'))?.focus({ preventScroll: true });
		back?.scrollIntoView({ block: 'nearest' });
	};

	// the open Feature's spec and Tickets once read, for the time their tab is closed
	let spec: { readonly id: string; readonly html: string } | null = null;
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
	// Reads the open Feature's spec and Tickets from the Tracker into their slot, which its Details have, once for each time the Feature opens, and on a phone only once it is on the screen. Its Tickets show at once.
	const readOpen = async () => {
		if (listAlone()) return;
		const slot = slotOf(factory);
		const id = slot?.dataset.read;
		if (!slot || id === undefined || slot.innerHTML !== '') return;
		const n = ++reading;
		swapIn(slot, '<p class="empty">Loading its spec and Tickets from the Tracker</p>');
		if (stepped) await rest();
		if (n !== reading) return;
		let answer: string;
		let went = false;
		try {
			const got = await fetch(`${FEATURE_PATH}?id=${encodeURIComponent(id)}&in=factory`, {
				cache: 'no-store'
			});
			answer = await got.text();
			went = got.ok;
		} catch {
			answer = fault(`could not reach nightjar ui to read ${id}; is it still running?`);
		}
		if (n !== reading) return;
		const read = document.createElement('template');
		read.innerHTML = answer;
		read.content.querySelector('details[data-key="fold-tickets"]')?.setAttribute('open', '');
		// a read that failed is asked for again when its tab opens again
		if (went) spec = { id, html: read.innerHTML };
		const into = slotOf(factory);
		if (into !== null) swapIn(into, read.innerHTML);
	};

	// the tab the last drawing had open
	let shownTab = openTab()?.id;
	// `event`: what the stream brought of the open Session with it
	const draw = (markup: string, event: unknown) => {
		const on = document.activeElement;
		const was = on !== null && factory.contains(on) ? on : null;
		const nth = was === null ? -1 : controls().findIndex((c) => c === was);
		const group = was?.closest<HTMLElement>('[data-group]')?.dataset.group;
		const before = pane()?.dataset.open;
		const waited = pane()?.dataset.yours !== undefined;
		const tab = shownTab;
		const found = document.getElementById('list-name')?.textContent;
		mapX = mapPanel()?.querySelector('[data-view="map"] > .wf-map')?.scrollLeft ?? mapX;
		const next = withKept(markup);
		const held = session.keep(next.content);
		const read = sessionPlace()?.dataset.sessionId;
		// the same Feature's tabs come back where its Session stood: as they were left, where they are the ones it was opened from
		const left =
			read !== undefined &&
			next.content.querySelector('#session') === null &&
			next.content.querySelector<HTMLElement>('#open')?.dataset.open === before;
		// a person who went on back to a phone's list stays where they are in it
		const returns = left && !listAlone();
		const from =
			left &&
			came?.feature === before &&
			came?.tab === next.content.querySelector('#tabs [aria-selected="true"]')?.id
				? came
				: null;
		for (const d of next.content.querySelectorAll<HTMLElement>('#open details[data-key]')) {
			const open = from?.folds.get(d.dataset.key ?? '');
			if (open !== undefined) d.toggleAttribute('open', open);
		}
		const put = () => {
			swapIn(factory, next.innerHTML, held);
		};
		// the Map moves only where the same Feature's stays open through the drawing
		const goesOn =
			next.content.querySelector<HTMLElement>('#open')?.dataset.open === before &&
			next.content.querySelector('#panel-map') !== null;
		if (goesOn && mapIn !== null) mapIn.live.redraw(put);
		else put();
		if (pane()?.dataset.open !== before) leaveMap();
		showMap();
		shownTab = openTab()?.id;
		moved = false;
		tickTimes();
		applyTab();
		acts.show();
		for (const id of settled) if (!waits(id)) settled.delete(id);
		const open = pane();
		const same = open?.dataset.open === before;
		const place = sessionPlace();
		// the person went to it; one whose Transcript turned up, or that a fix round took up again, moves nobody
		const opens = place !== null && !(same && place.dataset.sessionId === read);
		if (place === null) session.stop();
		// a field of an Open issue is found by the issue it answers, as the steps before it may have changed
		const answering = was?.closest('form[data-reply]') != null;
		if (!arriving && !lands && !opens && !returns && !(answering && replyRefocus()))
			focusBack(was, nth, group, same);
		// a phone on its list hears of what the person did, not of a Feature that is not on the screen
		const away = listAlone();
		const news = [
			...(did !== null && !told && !(away && did.action === 'left') ? [didWords(did)] : []),
			...(open !== null && !same && !away ? [open.dataset.says ?? ''] : []),
			// one that enters Your move stays on its tab, so what it asks is a tab away
			...(open !== null && same && !away && !waited && open.dataset.yours !== undefined
				? [`${open.dataset.name ?? ''} now waits on you. Its Your move tab says what for.`]
				: [])
		];
		if (news.length > 0) say(news.join(' '));
		told = true;
		if (open !== null && !same) {
			reading++;
			spec = null;
			// a person down in the last Feature starts the next one at its top; a phone's screen is `reveal`'s
			if (!phone.matches && open.getBoundingClientRect().top < 0)
				open.scrollIntoView({ block: 'start' });
		}
		const finds = document.getElementById('list-name')?.textContent;
		if (on !== null && on === search() && finds !== found) say(finds ?? '');
		showScreen();
		if (reveals !== null && !opens && !returns) reveal(reveals);
		reveals = null;
		if (arriving && !opens) document.getElementById('open-name')?.focus({ preventScroll: true });
		arriving = false;
		if (!same || shownTab !== tab) showTab();
		// the drawing wrote the row anew, without its edges
		else tabEdge();
		sizeBar();
		if (place !== null && opens) showSession(place, event);
		else if (place !== null && place !== held) session.start(place, event);
		else if (place !== null) session.take(event);
		if (lands) land();
		else if (returns) showTabAgain(from);
		void readOpen();
		pin();
		if (opensFirst && drawnFind() === (search()?.value.trim() ?? '')) {
			opensFirst = false;
			factory.querySelector<HTMLAnchorElement>('a.fy-row')?.click();
		}
	};
	// Enter in the search opens the first Feature found, once the list on the page is the one for the words in the field
	let opensFirst = false;
	const drawnFind = () => new URLSearchParams(drawnAt()).get('find') ?? '';

	// the person goes somewhere themselves: no search or step of before moves the page after it
	const settle = () => {
		arriving = false;
		lands = false;
		roving = false;
		opensFirst = false;
		for (const el of factory.querySelectorAll(
			'[aria-busy="true"]:is(.lb-panel, a, [data-session])'
		)) {
			el.removeAttribute('aria-busy');
			el.classList.remove('fy-wait');
		}
		clearTimeout(finding);
		clearTimeout(stepping);
		finding = undefined;
		stepping = undefined;
	};
	// Says that what was pressed is on its way, and dims it (factory.css) where the drawing is slow enough to notice, so a quick one does not flicker. The drawing takes both off
	const WAIT_MS = 200;
	const busy = (el: Element) => {
		el.setAttribute('aria-busy', 'true');
		setTimeout(() => {
			if (el.getAttribute('aria-busy') === 'true') el.classList.add('fy-wait');
		}, WAIT_MS);
	};
	// Puts a Feature at its address. A phone holds one Feature over its list, whichever led there, so its Back leads to the list and not through every Feature a Go went on from; a wider window has an entry for each.
	const goTo = (query: string) => {
		if (phone.matches) {
			// a Session is a screen over its Feature's, whose entry takes the address; one that leads to another Feature's Session gives that its own place, still over the tab the person came from
			if (seat === 'session' && sessionOf(query) === null) stepBack(query);
			else setAddress(query);
			return;
		}
		if (seat === 'over' || seat === 'session') seat = null;
		if (query !== location.search) setAddress(query, true);
	};
	// Opens a Session where the tabs are. It is one step of the browser's history from the tab it was opened from, however many Sessions Before and After go through, so Back always leads to that tab.
	const goSession = (id: string, chosen: string | null, by: Element) => {
		const onTab = sessionOf(at) === null;
		if (onTab) came = leaveTab(id, by);
		settle();
		moved = false;
		stepped = false;
		reveals = null;
		line = chosen;
		const query = withSession(at, id);
		// until the drawing comes, the link says it was pressed (factory.css)
		if (query !== at) busy(by);
		if (onTab) seat = 'session';
		setAddress(query, onTab);
		listen(query);
	};
	// From a Session to a tab of its Feature: the link back is the browser's own Back where that leads to the tab
	const leaveSession = (to: string, back: boolean) => {
		settle();
		moved = false;
		stepped = false;
		reveals = null;
		line = null;
		if (back && seat === 'session') stepBack(to);
		else goTo(to);
		listen(to);
	};
	// the Session a link leads to, at a line of it or not; a link that came with a Feature's spec (`readOpen`) names it as its own page does
	const sessionBy = (link: Element) => {
		if (link.closest('#open') === null) return null;
		const named = link.getAttribute('data-session');
		if (named !== null) return { id: named, line: link.getAttribute('data-line') };
		const [, id, chosen] =
			/^\/sessions\/([\w-]+)(?:\?from=[a-z]+)?(?:#((?:passage|call)-\d+))?$/.exec(
				link.getAttribute('href') ?? ''
			) ?? [];
		return id === undefined || link.closest('.fy-session') !== null
			? null
			: { id, line: chosen ?? null };
	};
	// a person at work in the open Feature of a wider window means to have it open, so a phone turned back shows it, not its list
	const atWork = (e: Event) => {
		if (phone.matches || seat !== 'list') return;
		if (!(e.target instanceof Element) || e.target.closest('#open') === null) return;
		seat = null;
		rename();
		showScreen();
	};
	for (const kind of ['focusin', 'click']) factory.addEventListener(kind, atWork);
	// a press that asks for a tab or a window of its own is the browser's
	const plain = (e: MouseEvent) =>
		e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
	const pressOn = (e: MouseEvent, selector: string) =>
		e.target instanceof Element && plain(e) ? e.target.closest<HTMLAnchorElement>(selector) : null;
	// Opens a tab of the open Feature, whose address is `to`: marked at once, drawn once its panel comes. The heading and the page's scroll stay, and a wider window has an entry in its history for it (`goTo`). The Map opens on the part the person left open there.
	const goTab = (to: string, by: 'press' | 'link' | 'arrow') => {
		const name = new URLSearchParams(to).get('tab') ?? 'yours';
		const left = name === 'map' && by !== 'link' ? map?.chosen() : null;
		const query = left ? withPart(to, left) : to;
		const again = roving;
		settle();
		moved = false;
		stepped = false;
		reveals = null;
		lands = by === 'link';
		roving = by === 'arrow';
		// the tab is marked at once, so what still stands under it is shown as on its way out until the drawing comes
		const panel = pane()?.querySelector('.lb-panel');
		if (panel && panel.id !== `panel-${name}`) busy(panel);
		for (const tab of tabRow()?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []) {
			const on = tab.dataset.tab === name;
			tab.setAttribute('aria-selected', String(on));
			tab.tabIndex = on ? 0 : -1;
		}
		if (again && roving) setAddress(query);
		else goTo(query);
		listen(query);
	};
	factory.addEventListener('click', (e) => {
		// a part on the Map opens in place, by the Map's own script
		const link = pressOn(e, 'a[data-go]:not([data-box]), #open a[href^="/sessions/"]');
		if (!link) return;
		const opened = sessionBy(link);
		// two tries compared open on a page of their own, and so does a Session of no Feature
		if (opened === null && link.dataset.go === undefined) return;
		e.preventDefault();
		if (opened !== null) {
			goSession(opened.id, opened.line, link);
			return;
		}
		if (link.id === 'session-back' || link.id === 'session-go') {
			leaveSession(link.search, link.id === 'session-back');
			return;
		}
		if (link.closest('.lb-body') !== null) {
			goTab(link.search, link.matches('[role="tab"]') ? 'press' : 'link');
			return;
		}
		settle();
		moved = true;
		stepped = false;
		const opens = link.matches('.fy-win, .fy-row, .fy-open a');
		reveals = opens ? 'open' : 'list';
		// Enter's click, and the one Enter in the search makes, count no press of a pointer
		arriving = opens && e.detail === 0;
		if (opens && seat === 'list') {
			const feature = new URLSearchParams(link.search).get('feature') ?? '';
			pressed = { id: link.id, feature };
			seat = 'over';
			setAddress(link.search, true);
		} else if (opens) {
			line = null;
			goTo(link.search);
		} else if (shownAs(link.search) !== location.search) {
			// another group listed beside an open Session is a step of its own, so the tab is no longer one step back
			if (seat === 'session') seat = null;
			setAddress(link.search, true);
		}
		listen(link.search);
	});
	// the way back on a phone is its own Back, so the two never disagree
	factory.addEventListener('click', (e) => {
		if (!phone.matches || pressOn(e, '.fy-tolist') === null) return;
		e.preventDefault();
		if (seat === 'over') {
			history.back();
			return;
		}
		seat = 'list';
		rename();
		showScreen();
	});
	addEventListener('popstate', () => {
		seat = seatOf();
		if (leaving !== null) {
			const to = leaving;
			leaving = null;
			rename(to);
			seatOver();
			return;
		}
		const list = listAlone();
		// a phone's list names no Feature, so the one that was open stays drawn for the way forward and for a turned phone
		const to = list
			? withFeature(location.search, pane()?.dataset.open)
			: lineless(location.search);
		const reading = sessionOf(at);
		const same = list ? reading === null && withFeature(at) === withFeature(to) : to === at;
		line = lineOf(location.search);
		if (same && reading !== null) session.moved();
		// forward to a Session from the tab it was opened from
		const next = sessionOf(to);
		if (reading === null && next !== null) came = leaveTab(next);
		if (list) {
			settle();
			reveals = null;
		}
		if (list || same) showScreen();
		// a link within the page (the skip link) moves the address too, and asks for no other drawing
		if (same) {
			rename();
			seatOver();
			return;
		}
		settle();
		moved = true;
		stepped = false;
		if (phone.matches && !list) reveals = 'open';
		// a tab a Session was opened from comes back as it was left, not at the part its address names
		lands = !list && partOf(to) !== null && next === null && (reading === null || came === null);
		listen(to);
		// a tab of a wider window, which had no list under it, has one on the phone that window was turned to
		seatOver();
	});
	// The tabs' own keys: the left and right arrows go round the row, Home and End to its ends, and each opens the tab it comes to. `j`, `k` and the other arrows are the list's (below).
	factory.addEventListener('keydown', (e) => {
		if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
		const on = e.target instanceof Element ? e.target.closest('#tabs [role="tab"]') : null;
		if (on === null) return;
		const tabs = Array.from(tabRow()?.querySelectorAll<HTMLAnchorElement>('[role="tab"]') ?? []);
		const here = tabs.findIndex((t) => t === on);
		const to = { ArrowLeft: here - 1, ArrowRight: here + 1, Home: 0, End: -1 }[e.key];
		if (to === undefined) return;
		e.preventDefault();
		const tab = tabs.at(to % tabs.length);
		if (tab === undefined || tab === on) return;
		tab.focus();
		goTab(tab.search, 'arrow');
	});
	// A turned phone or a resized window changes only which of the two is in sight: nothing is drawn again, so the open Feature, a pick and the focus stay. Focus on a window that a phone has no room for goes to its group's name
	phone.addEventListener('change', () => {
		// the Menu's pages stand in the bar of a wider window
		const pages = document.getElementById('fy-pages');
		if (!phone.matches && pages?.matches(':popover-open')) pages.hidePopover();
		const held = document.activeElement;
		if (held !== null && offWall(held)) nameOver(held)?.focus({ preventScroll: true });
		seatOver();
		rename();
		showScreen(true);
		if (seat !== 'list') placeAt()?.scrollIntoView({ block: 'nearest' });
		refit();
		void readOpen();
	});
	// Where the person is in the open Feature: the line they chose in a Session, else what has the focus. A Session's heading has it from the opening on, however far down they read, so it tells nothing.
	const placeAt = () => {
		const open = pane();
		const on = document.activeElement;
		const reading = sessionPlace();
		const chosen = line === null ? null : reading?.querySelector('.tx-list a[aria-current="true"]');
		if (chosen != null) return chosen;
		if (on !== null && open?.contains(on) === true && on.id !== 'session-name') return on;
		return reading ?? open;
	};
	// what a new width moves inside its own box: the row of tabs, and the end of a Session that is followed
	const refit = () => {
		showTab();
		sizeBar();
		session.resized();
	};
	// a phone's bar and its keyboard change the height alone, which moves neither
	let width = innerWidth;
	addEventListener('resize', () => {
		if (innerWidth === width) return;
		width = innerWidth;
		refit();
	});

	// a phone's way past the wall, which leaves no entry in its history
	factory.addEventListener('click', (e) => {
		const list = pressOn(e, '.fy-jump') === null ? null : document.getElementById('list');
		if (list === null) return;
		e.preventDefault();
		list.scrollIntoView({ block: 'start' });
		list.focus({ preventScroll: true });
	});

	const findNow = (field: HTMLInputElement) => {
		finding = undefined;
		const query = new URLSearchParams(at);
		if (field.value.trim() === '') query.delete('find');
		else query.set('find', field.value.trim());
		const next = `?${query.toString()}`;
		setAddress(next);
		listen(next);
	};
	factory.addEventListener('submit', (e) => {
		e.preventDefault();
		const field = search();
		if (field === null || field.value.trim() === '') return;
		if (drawnFind() === field.value.trim()) {
			factory.querySelector<HTMLAnchorElement>('a.fy-row')?.click();
			return;
		}
		clearTimeout(finding);
		opensFirst = true;
		findNow(field);
	});
	const FIND_MS = 150;
	factory.addEventListener('input', (e) => {
		const field = search();
		if (field === null || e.target !== field) return;
		arriving = false;
		opensFirst = false;
		clearTimeout(finding);
		finding = setTimeout(() => {
			findNow(field);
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
		// a phone's Menu lies over the list, so no key steps through it from there
		if (phone.matches && on?.closest('.fy-menu, #fy-pages')) return;
		// inside the open Feature the arrows scroll the page, to read it; on a phone's Feature they do so from anywhere
		const reads = phone.matches && seat !== 'list';
		if (e.key.startsWith('Arrow') && (reads || on?.closest('#open, #fy-pages'))) return;
		const rows = Array.from(factory.querySelectorAll<HTMLAnchorElement>('a.fy-row'));
		if (rows.length === 0) return;
		e.preventDefault();
		const focused = rows.findIndex((r) => r === document.activeElement);
		const here = focused === -1 ? rows.findIndex((r) => r.hasAttribute('aria-current')) : focused;
		const row = here === -1 ? rows[by === 1 ? 0 : rows.length - 1] : rows[here + by];
		if (row === undefined) return;
		mark(row);
		row.focus();
		arriving = false;
		clearTimeout(stepping);
		stepping = setTimeout(() => {
			stepping = undefined;
			stepped = true;
			line = null;
			if (phone.matches) {
				reveals = 'open';
				goTo(row.search);
			} else {
				// the steps through a wider window's list share one entry of its history
				if (seat === 'list' || seat === 'session') seat = null;
				setAddress(row.search);
			}
			listen(row.search);
		}, STEP_MS);
	});

	tickTimes();
	applyTab();
	setInterval(tickTimes, 1000);
	seatOver();
	showScreen();
	showTab();
	showMap();
	sizeBar();
	const opened = sessionPlace();
	if (opened !== null) showSession(opened, null);
	else if (partOf(at) !== null && !listAlone()) land();
	pin();
	void readOpen();
})();
