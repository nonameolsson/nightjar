// PROTOTYPE, throw away: what should a Your move card say of *why* it waits on the person?
// Three variants of Today's Your move band, switchable with `?variant=A|B|C` and a floating bar, shown only under `npm run ui:dev -- causes`.
// The cause is guessed here from the card's raw reason and its pull request's facts; the real thing would have the build record it.

export type CauseKey =
	| 'conflict'
	| 'pullChecks'
	| 'changes'
	| 'check'
	| 'machine'
	| 'unreachable'
	| 'question'
	| 'outOfReach'
	| 'review'
	| 'stranded'
	| 'unknown';

export interface Cause {
	readonly key: CauseKey;
	// the label, a few words
	readonly label: string;
	// who acts: the person, or Nightjar once it can (nothing to fix in the Feature)
	readonly who: 'you' | 'nightjar';
	// one sentence: what happened and the move
	readonly sentence: string;
}

const CAUSES: Record<CauseKey, Omit<Cause, 'key'>> = {
	conflict: {
		label: 'Merge conflict',
		who: 'you',
		sentence: 'Its branch no longer merges into the base. Resolve the conflict on the branch.'
	},
	pullChecks: {
		label: 'Pull checks red',
		who: 'you',
		sentence: 'A check on the pull request failed. Open the failing check and fix the branch.'
	},
	changes: {
		label: 'Changes requested',
		who: 'you',
		sentence:
			'A reviewer asked for changes. Give the Go to have Nightjar answer them, or change the branch yourself.'
	},
	check: {
		label: 'Check failed',
		who: 'you',
		sentence:
			"The repo's check stayed red after its fix rounds. Read the failure, fix it or the Ticket, then give the Go again."
	},
	machine: {
		label: 'Machine problem',
		who: 'you',
		sentence:
			'Something on this machine stopped the build, not the code. Fix it on the machine, then give the Go again.'
	},
	unreachable: {
		label: "Couldn't reach GitHub",
		who: 'nightjar',
		sentence:
			'Nightjar lost the connection to GitHub. Nothing to fix in the Feature: give the Go again once GitHub answers.'
	},
	question: {
		label: 'Question to answer',
		who: 'you',
		sentence:
			'Nightjar has questions the Feature leaves open. Answer them on the Tracker, then give the Go again.'
	},
	outOfReach: {
		label: 'Out of the sandbox’s reach',
		who: 'you',
		sentence:
			"Its Sessions can't build this in the sandbox. Do that part yourself, or change the Feature."
	},
	review: {
		label: 'Review not satisfied',
		who: 'you',
		sentence:
			"Nightjar's own Review still asks for changes after its rounds. Fix them on the branch, or review it yourself."
	},
	stranded: {
		label: 'Run ended mid-build',
		who: 'nightjar',
		sentence:
			'The run that took it ended without an outcome. The next run repairs it, or give the Go again.'
	},
	unknown: {
		label: 'Stopped',
		who: 'you',
		sentence:
			'Nightjar stopped without naming a cause. Read Details and its last comment on the Tracker.'
	}
};

export interface CauseInput {
	readonly raw: string;
	readonly signal: string;
	readonly stranded?: boolean;
	readonly pull?: {
		readonly conflict?: boolean;
		readonly checks?: string;
		readonly changes?: boolean;
	};
}

// Guesses the cause; the order matters, as a raw reason can match more than one
export function causeOf(c: CauseInput): Cause {
	const key = ((): CauseKey => {
		if (c.pull !== undefined) {
			if (c.pull.conflict === true) return 'conflict';
			if (c.pull.checks === 'red') return 'pullChecks';
			if (c.pull.changes === true) return 'changes';
		}
		if (c.stranded === true) return 'stranded';
		const r = c.raw;
		if (/could not reach|error connecting|ECONN|i\/o timeout|ETIMEDOUT|\b50[234]\b/i.test(r))
			return 'unreachable';
		if (/git commit|1Password|signing|credential|permission denied|bwrap|sandbox/i.test(r))
			return 'machine';
		if (/check failed/i.test(r)) return 'check';
		if (/out of reach/i.test(r)) return 'outOfReach';
		if (/questions/i.test(r)) return 'question';
		if (/Review still asks/i.test(r)) return 'review';
		if (c.signal === 'needs info') return 'question';
		return 'unknown';
	})();
	return { key, ...CAUSES[key] };
}

export const PROTOTYPE_CAUSE = (): boolean => process.env.NIGHTJAR_PROTOTYPE_CAUSE === '1';

// the variant bar and its switching: the variant is on <html>, so the page's live swaps keep it
export const CAUSE_SCRIPT = `(() => {
	const keys = ['A', 'B', 'C'];
	const names = { A: 'Chip on the card', B: 'Cause as headline', C: 'Grouped by cause' };
	const url = new URL(location.href);
	let v = keys.includes(url.searchParams.get('variant')) ? url.searchParams.get('variant') : 'A';
	const bar = document.createElement('div');
	bar.id = 'proto-bar';
	bar.innerHTML = '<button type="button" data-d="-1" aria-label="Previous variant">&larr;</button><span></span><button type="button" data-d="1" aria-label="Next variant">&rarr;</button>';
	document.body.append(bar);
	const set = (next) => {
		v = next;
		document.documentElement.dataset.variant = v;
		bar.querySelector('span').textContent = 'PROTOTYPE ' + v + ' (' + names[v] + ')';
		const u = new URL(location.href);
		u.searchParams.set('variant', v);
		history.replaceState(null, '', u);
	};
	const step = (d) => set(keys[(keys.indexOf(v) + d + keys.length) % keys.length]);
	bar.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) step(Number(b.dataset.d)); });
	document.addEventListener('keydown', (e) => {
		if (e.target.closest('input, textarea, [contenteditable]')) return;
		if (e.key === 'ArrowLeft') step(-1);
		if (e.key === 'ArrowRight') step(1);
	});
	set(v);
})();`;

export const CAUSE_STYLE = `
html:not([data-variant="A"]) [data-proto="A"], html:not([data-variant="B"]) [data-proto="B"], html:not([data-variant="C"]) [data-proto="C"] { display: none !important; }
#proto-bar { position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); z-index: 1000; display: flex; gap: 10px; align-items: center; background: #111; color: #fff; font: 600 13px/1 system-ui, sans-serif; padding: 8px 12px; border-radius: 999px; box-shadow: 0 4px 16px rgb(0 0 0 / .35); }
#proto-bar button { background: #333; color: #fff; border: 0; border-radius: 999px; width: 28px; height: 28px; font-size: 15px; cursor: pointer; }
/* A: a chip before the sentence */
.cause-chip { display: inline-block; font-size: 12px; font-weight: 650; padding: 1px 8px; border-radius: 999px; margin-right: 6px; border: 1px solid var(--ask); color: var(--ink); background: color-mix(in oklab, var(--ask) 22%, var(--bg)); white-space: nowrap; }
.cause-chip.nightjar { border-color: var(--blue); background: color-mix(in oklab, var(--blue) 16%, var(--bg)); }
/* B: the cause leads, who acts beside it, the raw reason shown open */
.cause-head { margin: 2px 0 4px; }
.cause-head b { display: block; font-size: 17px; line-height: 1.25; }
.cause-head .whose { font-size: 12px; color: var(--muted); }
.cause-head .whose.nightjar { color: var(--blue-ink); }
.cause-raw { font-family: var(--mono); font-size: 12px; color: var(--muted); border-left: 2px solid var(--line); padding-left: 8px; margin: 4px 0; overflow-wrap: anywhere; }
html[data-variant="B"] [data-band="yours"] .entry .now > .label { opacity: .55; font-size: 12px; }
/* C: one heading per cause, compact rows beneath */
.cause-group { margin: 0 0 12px; }
.cause-group > h3 { font-size: 13px; text-transform: none; margin: 4px 0 6px; display: flex; gap: 8px; align-items: baseline; }
.cause-group > h3 small { color: var(--muted); font-weight: 500; }
.cause-group > h3.nightjar::after { content: "Nightjar's to retry"; font-size: 11px; color: var(--blue-ink); font-weight: 500; }
.cause-row { display: grid; grid-template-columns: auto 1fr auto; gap: 4px 10px; align-items: baseline; padding: 6px 8px; border-top: 1px solid var(--line); }
.cause-row p { margin: 0; grid-column: 2 / 4; color: var(--muted); font-size: 13px; }
`;
