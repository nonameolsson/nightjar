// What a Ticket must hold, in the shape docs/ticket-contract.md sets: read the same way from a Feature file and from the Tracker.

const HEADING = /^(#{1,6})\s/;
const CRITERIA = /^(#{1,6})\s+Acceptance criteria\s*$/i;
const CHECKBOX = /^\s*[-*]\s+\[[ xX]\]\s+\S/;
const FENCE = /^\s*(```|~~~)/;
// the lines the build reads a Ticket's model and effort from (ticketLine), and its Takes
const SETTING = /^(?:\*\*)?(Model|Effort|Takes):(?:\*\*)?(.*)$/i;
const TAKES = /^(?:\*\*)?Takes:(?:\*\*)?(.*)$/i;
const MIN_TAKES = 2;
const MAX_TAKES = 4;

// what a Takes line must hold, after "its **Takes:** line"
export const TAKES_RULE =
	'must be a number from 2 to 4 or 2 to 4 model names, such as `**Takes:** 3` or `**Takes:** opus, sonnet`';
const TAKES_FAULT = `Its **Takes:** line ${TAKES_RULE}.`;

// How many times a Ticket asks to be built: so many Takes on its own model, or one Take on each model named, in order.
export type Takes = { readonly count: number } | { readonly models: readonly string[] };

// A Ticket's `**Takes:**` line, the first when there are several: null when there is none, a fault when it is out of the contract.
export function takesOf(body: string): Takes | { readonly fault: string } | null {
	const line = body
		.replace(/\r\n/g, '\n')
		.split('\n')
		.map((l) => TAKES.exec(l.trim()))
		.find((m) => m !== null);
	if (line === undefined) return null;
	const value = (line[1] ?? '').trim();
	const fault = { fault: TAKES_FAULT };
	if (/^\d+$/.test(value)) {
		const count = Number(value);
		return count >= MIN_TAKES && count <= MAX_TAKES ? { count } : fault;
	}
	const models = value.split(',').map((m) => m.trim().toLowerCase());
	const words = models.every((m) => /^\S+$/.test(m) && !/^\d+$/.test(m));
	return words && models.length >= MIN_TAKES && models.length <= MAX_TAKES ? { models } : fault;
}

// A Ticket's own `**Model:**` and `**Effort:**` line, its first word lower-cased; none when the line is absent or empty (a value stays on its own line).
export function ticketLine(body: string, name: string): string | undefined {
	const match = new RegExp(
		`^(?:\\*\\*)?${name}:(?:\\*\\*)?[^\\S\\r\\n]*(?!\\*\\*)(\\S+)`,
		'im'
	).exec(body);
	return match?.[1]?.toLowerCase();
}

// A Ticket's Model and Effort as the build reads them; a key is absent where the Ticket sets none, so the repo's default holds.
export function ticketSettings(body: string): { model?: string; effort?: string } {
	const model = ticketLine(body, 'Model');
	const effort = ticketLine(body, 'Effort');
	return {
		...(model === undefined ? {} : { model }),
		...(effort === undefined ? {} : { effort })
	};
}

// Whether the lines hold an "Acceptance criteria" heading with a checklist item under it,
// before the next heading of its level or above. A code block holds neither.
export function hasAcceptanceCriteria(lines: readonly string[]): boolean {
	let fenced = false;
	let under: number | null = null;
	for (const line of lines) {
		if (FENCE.test(line)) fenced = !fenced;
		if (fenced) continue;
		const criteria = CRITERIA.exec(line);
		if (criteria) {
			under = criteria[1]?.length ?? 1;
			continue;
		}
		const heading = HEADING.exec(line);
		if (heading && under !== null && (heading[1]?.length ?? 1) <= under) under = null;
		else if (under !== null && CHECKBOX.test(line)) return true;
	}
	return false;
}

// What a body says under its "Acceptance criteria" heading, up to the next heading of its level or above, as Markdown; null when it has no such heading. A code block holds no heading.
export function acceptanceCriteria(body: string): string | null {
	let fenced = false;
	let under: number | null = null;
	const found: string[] = [];
	for (const line of body.replace(/\r\n/g, '\n').split('\n')) {
		if (FENCE.test(line)) fenced = !fenced;
		const criteria = fenced ? null : CRITERIA.exec(line);
		const heading = fenced ? null : HEADING.exec(line);
		if (under === null) {
			if (criteria) under = criteria[1]?.length ?? 1;
		} else if (heading && (heading[1]?.length ?? 1) <= under) break;
		else found.push(line);
	}
	return under === null ? null : found.join('\n').trim();
}

// The checklist items under a body's "Acceptance criteria" heading (as `acceptanceCriteria` reads it), each as its text without the checkbox; none for a body without the heading. A nested item counts too.
export function criteriaOf(body: string): string[] {
	const text = acceptanceCriteria(body);
	if (text === null) return [];
	let fenced = false;
	return text.split('\n').flatMap((line) => {
		if (FENCE.test(line)) fenced = !fenced;
		if (fenced || !CHECKBOX.test(line)) return [];
		return [line.replace(/^\s*[-*]\s+\[[ xX]\]\s+/, '').trim()];
	});
}

// The names of the Model, Effort and Takes lines that are there with no value, as "Model".
export function emptySettings(lines: readonly string[]): string[] {
	return lines.flatMap((line) => {
		const setting = SETTING.exec(line.trim());
		return setting !== null && (setting[2] ?? '').trim() === '' ? [setting[1] ?? ''] : [];
	});
}

// Whether a setting's name, as emptySettings gives it, is the Takes line.
export const isTakes = (name: string) => name.toLowerCase() === 'takes';

// What a Ticket's body lacks against the contract, each fault worded for a person; none when it holds.
export function ticketFaults(body: string): string[] {
	const lines = body.replace(/\r\n/g, '\n').split('\n');
	const faults: string[] = [];
	if (!hasAcceptanceCriteria(lines)) {
		faults.push(
			'It has no "Acceptance criteria" heading with a checklist under it; add the heading with "- [ ]" items.'
		);
	}
	// an empty Takes line is named by its own fault, which says what it takes
	for (const name of emptySettings(lines).filter((n) => !isTakes(n))) {
		faults.push(`Its **${name}:** line has no value; give it one or leave the line out.`);
	}
	const takes = takesOf(body);
	if (takes !== null && 'fault' in takes) faults.push(takes.fault);
	return faults;
}
