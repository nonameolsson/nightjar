// The Session page's half of the Fleet's actions (`sessionActionsHtml` in src/ui-session-actions.ts), run inside the element it is given: a press posts the action to the page's own server after a second press, as on the Fleet (SACT_ASK), and the result says how it went. The Session page and the Logbook page start it over the whole page, at the foot of this file; a page that starts its parts itself says so (`data-holds-parts` on its body).
interface ActionsPart {
	// a click anywhere: on an action it arms or posts it, and anywhere else it calls off a press waiting for its second; true when it was an action
	readonly click: (el: Element | null, e: Pick<MouseEvent, 'detail' | 'timeStamp'>) => boolean;
	readonly stop: () => void;
}

// Starts the buttons in `within`, which are found anew each time, and drawn again when a push brings the head (`head-drawn`, heard on `redrawn`), so a press waiting for its second keeps waiting across it. Starting them there again, for another Session, first ends the ones before.
function startSessionActions(
	within: HTMLElement | Document,
	redrawn: Pick<EventTarget, 'addEventListener'> | null = within
): ActionsPart {
	startSessionActions.started.get(within)?.stop();
	// a script run over stand-in elements may have no AbortController, and nothing there to end
	const ended = typeof AbortController === 'function' ? new AbortController() : null;
	const signal = ended?.signal;
	// the action pressed once and waiting for its second press, whether a press is in flight, and what the last one said
	let sactArmed: string | null = null;
	let sactArmedAt = 0;
	// how soon after the first press a click by pointer is the same double-click, and does nothing
	const SACT_SETTLE_MS = 500;
	const SACT_BUTTONS = 'button[data-saction]';
	let sactBusy = false;
	let sactResult: { ok: boolean; text: string } | null = null;
	// the action whose button had the focus as it was pressed, so the focus needs a place once the button goes
	let sactHeld: string | null = null;
	let isStopped = false;
	// the button of this element that a press, a key or the focus is on
	function sactOf(el: EventTarget | null): HTMLElement | null {
		const act = el instanceof Element ? el.closest<HTMLElement>(SACT_BUTTONS) : null;
		return act && (within === document || within.contains(act)) ? act : null;
	}
	// what Give the Go asks instead while replies on the page are picked or written and not sent (src/browser/reply.ts marks their lines): a Go builds without them
	function sactUnsent(action: string): string {
		const n =
			action === 'giveGo'
				? within.querySelectorAll('li[data-state][data-pending="true"]').length
				: 0;
		return n === 0
			? ''
			: `${String(n)} ${n === 1 ? 'reply' : 'replies'} not sent. Press again to go without`;
	}
	function sactShow(): void {
		for (const b of within.querySelectorAll<HTMLButtonElement>(SACT_BUTTONS)) {
			// the selector holds the attribute, so it is there
			const action = b.dataset.saction ?? '';
			const armed = sactArmed === action;
			b.dataset.armed = String(armed);
			b.textContent =
				(armed
					? sactUnsent(action) || (b.dataset.sask ?? SACT_ASK[action])
					: SACT_BUTTON[action]) ?? '';
			// its name starts with the words it shows, for a person who speaks them to press it
			b.setAttribute('aria-label', `${b.textContent} ${idText(b.dataset.starget ?? '')}`);
			// not disabled while a press is on its way, as that would drop the focus
			b.setAttribute('aria-disabled', String(sactBusy));
		}
		// the ask, told to a screen reader: the button shows it already
		const asked = sactArmed === null ? '' : sactUnsent(sactArmed) || (SACT_AGAIN[sactArmed] ?? '');
		for (const out of within.querySelectorAll<HTMLElement>('[data-sasked]'))
			if (out.textContent !== asked) out.textContent = asked;
		for (const out of within.querySelectorAll<HTMLElement>('[data-sresult]')) {
			out.hidden = sactResult === null;
			out.textContent = sactResult === null ? '' : sactResult.text;
			out.dataset.ok = sactResult === null ? '' : String(sactResult.ok);
		}
	}
	// why the page's server refused a press, as its answer says; nothing when it says none
	async function sactWhy(res: Response): Promise<string> {
		try {
			const body: unknown = await res.json();
			return typeof body === 'object' &&
				body !== null &&
				'why' in body &&
				typeof body.why === 'string'
				? body.why
				: '';
		} catch {
			return '';
		}
	}
	async function sactAct(button: HTMLElement): Promise<void> {
		const action = button.dataset.saction;
		const target = button.dataset.starget;
		if (action === undefined || target === undefined || !SACT_DONE[action]) return;
		const failed = SACT_FAILED[action] ?? '';
		sactBusy = true;
		sactHeld = document.activeElement === button ? action : null;
		sactResult = { ok: true, text: 'Working' };
		sactShow();
		let result: { ok: boolean; text: string };
		try {
			const res = await fetch(ACTION_PATH + action + '?feature=' + encodeURIComponent(target), {
				method: 'POST'
			});
			const said = await sactWhy(res);
			result = res.ok
				? { ok: true, text: SACT_DONE[action] }
				: {
						ok: false,
						text: failed + ': ' + (said || unansweredWhy(res.status))
					};
		} catch {
			result = { ok: false, text: failed + ': ' + unansweredWhy(0) };
		}
		// what a press on another Session said is not this one's
		if (isStopped) return;
		sactResult = result;
		sactBusy = false;
		if (!result.ok) sactHeld = null;
		sactShow();
	}
	function sactDisarm(): void {
		if (sactArmed === null) return;
		sactArmed = null;
		sactShow();
	}
	function sactPress(
		act: HTMLElement | null,
		e: Pick<MouseEvent, 'detail' | 'timeStamp'>
	): boolean {
		const action = act ? (act.dataset.saction ?? null) : null;
		const confirmed = sactArmed !== null && sactArmed === action;
		// a double-click is one press: its second click leaves the button asking. The keyboard's click has no count (`detail` 0), so its second press always stands.
		if (confirmed && (e.detail > 1 || (e.detail > 0 && e.timeStamp - sactArmedAt < SACT_SETTLE_MS)))
			return true;
		sactDisarm();
		if (!act || sactBusy) return false;
		if (action !== null && SACT_ASK[action] && !confirmed) {
			sactArmed = action;
			sactArmedAt = e.timeStamp;
			sactShow();
		} else void sactAct(act);
		return true;
	}
	// A push drew the head again: what a press waits for and said is put back, and where the button the person pressed is gone the focus goes to the headline that took its place, not to the top of the page
	function sactDrawn(): void {
		sactShow();
		const held = sactHeld;
		const still = Array.from(within.querySelectorAll<HTMLElement>(SACT_BUTTONS)).some(
			(b) => b.dataset.saction === held
		);
		if (held === null || still) return;
		sactHeld = null;
		const on = document.activeElement;
		if (on !== null && on !== document.body) return;
		// the Logbook page's headline, or the Session's own heading in another page
		const headline = within.querySelector<HTMLElement>('#lb-status, #session-name');
		if (headline === null) return;
		headline.tabIndex = -1;
		headline.focus({ preventScroll: true });
	}
	// heard on the whole page, as a click or a key outside the element calls a press off too
	document.addEventListener(
		'click',
		(e) => {
			sactPress(sactOf(e.target), e);
		},
		{ signal }
	);
	// heard on the way down, so Escape calls off the ask and leaves what is open on the page as it is
	document.addEventListener(
		'keydown',
		(e) => {
			// a held Enter presses over and over: only its first press counts
			if (e.repeat && sactOf(e.target)) e.preventDefault();
			if (e.key !== 'Escape' || sactArmed === null) return;
			e.preventDefault();
			e.stopPropagation();
			sactDisarm();
		},
		{ capture: true, signal }
	);
	document.addEventListener(
		'focusout',
		(e) => {
			if (sactOf(e.target) !== null && e.relatedTarget instanceof Element) sactDisarm();
		},
		{ signal }
	);
	redrawn?.addEventListener('head-drawn', sactDrawn, { signal });

	const part: ActionsPart = {
		click: (el, e) => sactPress(el ? el.closest<HTMLElement>(SACT_BUTTONS) : null, e),
		stop: () => {
			isStopped = true;
			ended?.abort();
			startSessionActions.started.delete(within);
			if (sactArmed === null && sactResult === null) return;
			sactArmed = null;
			sactResult = null;
			sactBusy = false;
			sactShow();
		}
	};
	startSessionActions.started.set(within, part);
	return part;
}
// the buttons running in each element
startSessionActions.started = new WeakMap<object, ActionsPart>();

if (document.querySelector('body[data-holds-parts]') === null)
	startSessionActions(document, document.getElementById('panels'));

// a click by its button, for a caller with no event to dispatch, on a page the buttons run over the whole of; its spec presses through it
function sactClick(el: Element | null, e: Pick<MouseEvent, 'detail' | 'timeStamp'>): boolean {
	return startSessionActions.started.get(document)?.click(el, e) ?? false;
}
