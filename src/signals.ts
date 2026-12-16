// The Signals (GLOSSARY.md): shown under names a Tracker configures, never as tracker states (docs/adr/0002).
export const SIGNALS = ['go', 'ready', 'working', 'needsInfo', 'human', 'explore'] as const;

// A Signal by its name in the code, whatever the repo calls it on its Tracker (GLOSSARY.md: Signal).
export type Signal = (typeof SIGNALS)[number];

// The name each Signal goes by on the repo's Tracker: `DEFAULT_SIGNAL_NAMES`, or what `factory.json`'s `signals` renames.
export type SignalNames = Readonly<Record<Signal, string>>;

// The Signals among an item's marks (labels, tags) under the repo's Signal names, matched ignoring case, in the order of SIGNALS. Other marks are not Signals.
export function signalsFrom(marks: readonly string[], names: SignalNames): Signal[] {
	const lower = new Set(marks.map((m) => m.toLowerCase()));
	return SIGNALS.filter((s) => lower.has(names[s].toLowerCase()));
}

// A Feature's Signals that count: ready belongs to a Ticket, so a stray one on a Feature (a Lone issue too) is left out wherever a Feature's Signals decide whether it has one.
export const featureSignals = (signals: readonly Signal[]): Signal[] =>
	signals.filter((s) => s !== 'ready');

// The names factory.json leaves unset: the Go has a mark of its own; the rest match the triage roles.
export const DEFAULT_SIGNAL_NAMES: SignalNames = {
	go: 'factory-go',
	ready: 'ready-for-agent',
	working: 'agent-working',
	needsInfo: 'needs-info',
	human: 'ready-for-human',
	explore: 'factory-explore'
};

// Triage roles of someone else's process: Nightjar never reads or sets them, so no Signal, and not the Nightjar mark, may take one.
export const RESERVED_NAMES = ['needs-triage', 'wontfix'] as const;

// The Nightjar mark's name when factory.json leaves `mark` unset. The mark is no Signal: Nightjar puts it on and never reads it.
export const DEFAULT_MARK = 'nightjar';
