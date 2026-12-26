// The presses of the factory: Give the Go, Stop and Take over, each asked for a second press as on today's page, and Take it back, which takes one (docs/adr/0021). It keeps what each button waits for and says how a press went beside it; the factory's own script (src/browser/factory.ts), which runs after it, decides what opens then.
type FactoryPress = { action: string; target: string; named: string };
function factoryActs(
	root: HTMLElement,
	on: {
		readonly say: (text: string) => void;
		// a press is on its way: what it returns hears whether it went through, and what the server said
		readonly press: (press: FactoryPress) => (went: boolean, text: string) => void;
	}
): { readonly show: () => void; readonly working: (target: string) => boolean } {
	const BUTTONS = 'button[data-cgo], button[data-ctake], button[data-faction]';
	// how soon after the first press a click by pointer is the same double-click, and does nothing
	const SETTLE_MS = 500;
	type Said = { readonly state: 'working' | 'done' | 'failed'; readonly fault?: string };
	const said = new Map<string, Said>();
	// the button pressed once and waiting for its second press; the ask stays until that press, Escape, a click elsewhere or focus leaving it, never on a clock
	let armed: string | null = null;
	let armedAt = 0;

	const pressOf = (b: HTMLElement): FactoryPress => {
		const { cgo, ctake, faction, ftarget } = b.dataset;
		const target = cgo ?? ctake ?? ftarget ?? '';
		return {
			action: cgo !== undefined ? 'giveGo' : ctake !== undefined ? 'takeBack' : (faction ?? ''),
			target,
			named: b.dataset.cnamed ?? target
		};
	};
	const keyOf = ({ action, target }: FactoryPress) => `${action} ${target}`;
	const set = (el: Element, name: string, value: string | null) => {
		if (el.getAttribute(name) === value) return;
		if (value === null) el.removeAttribute(name);
		else el.setAttribute(name, value);
	};
	const wordsOf = (b: HTMLElement, action: string, asks: boolean, now: Said | undefined) => {
		if (action === 'takeBack') return TAKE_BACK.button;
		if (now?.state === 'working') return (FLEET_WORKING[action] ?? '').replace(/ to$/, '');
		if (now?.state === 'done') return FLEET_DONE[action] ?? '';
		return (asks ? (b.dataset.cask ?? FLEET_ASK[action]) : FLEET_BUTTON[action]) ?? '';
	};

	// draws every button and what its press said, after a press and after each drawing of the page
	const show = () => {
		const drawn = new Set<string>();
		for (const b of root.querySelectorAll<HTMLElement>(BUTTONS)) {
			const press = pressOf(b);
			const key = keyOf(press);
			drawn.add(key);
			const now = said.get(key);
			const asks = armed === key;
			const words = wordsOf(b, press.action, asks, now);
			if (b.textContent !== words) b.textContent = words;
			set(b, 'data-armed', asks ? 'true' : null);
			// it keeps focus while the press is on its way, as a disabled button would drop it
			set(b, 'aria-disabled', now?.state === 'working' || now?.state === 'done' ? 'true' : null);
			if (press.action !== 'takeBack') {
				const to = press.action === 'giveGo' ? ' to ' : ' ';
				const again = asks ? `? ${FLEET_AGAIN[press.action] ?? ''}` : '';
				set(b, 'aria-label', words.replace(/\?$/, '') + to + press.named + again);
			}
			const out = b.parentElement?.querySelector<HTMLElement>('.fresult');
			if (!out) continue;
			const fault = now?.fault ?? '';
			if (out.textContent !== fault) out.textContent = fault;
			out.hidden = fault === '';
			out.dataset.ok = String(fault === '');
		}
		if (armed !== null && !drawn.has(armed)) armed = null;
		// what a press said is forgotten once its Feature is drawn without the button, and one that went through once another Feature is open, so a Feature that comes back offers it again
		const open = document.getElementById('open')?.dataset.open ?? '';
		for (const [key, { state }] of said) {
			const here = open !== '' && key.endsWith(` ${open}`);
			if (state !== 'working' && (here ? !drawn.has(key) : state === 'done')) said.delete(key);
		}
	};
	const disarm = () => {
		if (armed === null) return;
		armed = null;
		show();
	};
	const send = async (press: FactoryPress) => {
		const key = keyOf(press);
		said.set(key, { state: 'working' });
		const heard = on.press(press);
		show();
		const { ok, text } = await fleetPost(press.action, press.target);
		// the Fleet goes on offering Take over on a Build that Failed, so its button does not wait to leave
		if (!ok) said.set(key, { state: 'failed', fault: text });
		else if (press.action === 'takeOver') said.delete(key);
		else said.set(key, { state: 'done' });
		show();
		if (!ok) on.say(text);
		heard(ok, text);
	};

	document.addEventListener('click', (e) => {
		const b = e.target instanceof Element ? e.target.closest<HTMLElement>(BUTTONS) : null;
		const press = b === null ? null : pressOf(b);
		const key = press === null ? null : keyOf(press);
		const confirmed = armed !== null && armed === key;
		// a double-click is one press: its second click leaves the button asking. The keyboard's click has no count (`detail` 0), so its second press always stands.
		if (confirmed && (e.detail > 1 || (e.detail > 0 && e.timeStamp - armedAt < SETTLE_MS))) return;
		disarm();
		if (press === null || key === null) return;
		const now = said.get(key)?.state;
		if (now === 'working' || now === 'done') return;
		if (confirmed || press.action === 'takeBack') {
			void send(press);
			return;
		}
		said.delete(key);
		armed = key;
		armedAt = e.timeStamp;
		show();
	});
	document.addEventListener('keydown', (e) => {
		// a held Enter presses over and over: only its first press counts
		if (e.repeat && e.target instanceof Element && e.target.closest(BUTTONS)) e.preventDefault();
		if (e.key === 'Escape') disarm();
	});
	document.addEventListener('focusout', (e) => {
		const from = e.target instanceof Element ? e.target.closest(BUTTONS) : null;
		if (from !== null && e.relatedTarget instanceof Element) disarm();
	});
	return {
		show,
		working: (target) =>
			[...said].some(([key, { state }]) => state === 'working' && key.endsWith(` ${target}`))
	};
}
