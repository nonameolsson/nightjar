// What a Ticket must hold, in the shape docs/ticket-contract.md sets: read the same way from a Feature file and from the Tracker.

const HEADING = /^(#{1,6})\s/;
const CRITERIA = /^(#{1,6})\s+Acceptance criteria\s*$/i;
const CHECKBOX = /^\s*[-*]\s+\[[ xX]\]\s+\S/;
const FENCE = /^\s*(`{3,}|~{3,})(.*)$/;
// the lines the build reads a Ticket's model and effort from (ticketLine), and its Takes
const SETTING = /^(?:\*\*)?(Model|Effort|Takes):(?:\*\*)?(.*)$/i;
const TAKES = /^(?:\*\*)?Takes:(?:\*\*)?(.*)$/i;
const MODEL = /^(?:\*\*)?Model:(?:\*\*)?(.*)$/i;
// the fewest and the most Takes a Workflow's `takes` or a list of models gives, and the most a count gives
export const MIN_TAKES = 2;
export const MAX_TAKES = 4;

// what a Takes line must hold, after "its **Takes:** line"; a count of 1 is one build, so a Ticket may opt out of its Workflow's takes
export const TAKES_RULE =
	'must be a number from 1 to 4 or 2 to 4 model names, such as `**Takes:** 3` or `**Takes:** opus, sonnet`';
const TAKES_FAULT = `Its **Takes:** line ${TAKES_RULE}.`;

// what a Workflow's `takes` must hold, after "takes"
export const WORKFLOW_TAKES_RULE =
	'must be a number from 2 to 4 or 2 to 4 model names, such as 3 or ["opus", "sonnet"]';

// How many times a Ticket asks to be built: so many Takes on its own model, or one Take on each model named, in order. A count of 1 is one build.
export type Takes = { readonly count: number } | { readonly models: readonly string[] };

// A model's name in a list of models: one word with no comma, and not a number. A Workflow's `takes` gives zod this as a pattern, so the JSON Schema states it too (schema/factory.schema.json).
export const MODEL_NAME = /^(?!\d+$)[^\s,]+$/;
export const isModelName = (m: string) => MODEL_NAME.test(m);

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
		return count >= 1 && count <= MAX_TAKES ? { count } : fault;
	}
	const models = value.split(',').map((m) => m.trim().toLowerCase());
	const words = models.every(isModelName);
	return words && models.length >= MIN_TAKES && models.length <= MAX_TAKES ? { models } : fault;
}

// A Ticket's body without its `**Model:**` and `**Takes:**` lines, as the judge of its Takes reads it: a Take's model is no reason to pick it (docs/adr/0027), and a list of models there would name each Take's model by its place.
export function withoutModelAndTakesLines(body: string): string {
	return body
		.split('\n')
		.filter((l) => !MODEL.test(l.trim()) && !TAKES.test(l.trim()))
		.join('\n');
}

// A Workflow's `takes` as factory.json writes it: a count, or a list of models, which are lower-cased as a Takes line's are.
export function workflowTakes(value: number | readonly string[]): Takes {
	return typeof value === 'number'
		? { count: value }
		: { models: value.map((m) => m.toLowerCase()) };
}

// The Takes a Ticket is built with, and whether its Workflow's `takes` gave them.
export interface TakesPlan {
	readonly takes: Takes;
	readonly fromWorkflow: boolean;
}

// The Takes a Ticket is built with: its own `**Takes:**` line wins, even a 1; else its Workflow's `takes`, where a `**Model:**` line of the Ticket wins over a list of models, so the Ticket gets that many Takes on its own model. Null for one build: no line and no `takes`, a line of 1, or a line out of the contract (ticketFaults names it).
export function takesPlan(body: string, workflow: Takes | undefined): TakesPlan | null {
	const own = takesOf(body);
	if (own !== null) {
		return 'fault' in own || ('count' in own && own.count === 1)
			? null
			: { takes: own, fromWorkflow: false };
	}
	if (workflow === undefined) return null;
	if ('models' in workflow && ticketLine(body, 'Model') !== undefined) {
		return { takes: { count: workflow.models.length }, fromWorkflow: true };
	}
	return { takes: workflow, fromWorkflow: true };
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

// Whether each line is part of a fenced code block, its fences too, as Markdown reads it: only the mark that opened a block closes it, at least as long and with nothing after it, so a block may show the other kind of fence. A block nobody closes runs to the end.
export function inCode(lines: readonly string[]): boolean[] {
	let open: string | null = null;
	return lines.map((line) => {
		const [, mark = '', after = ''] = FENCE.exec(line) ?? [];
		if (open !== null) {
			if (mark.startsWith(open) && after.trim() === '') open = null;
			return true;
		}
		// backticks after backticks are code within a line, not a fence
		if (mark === '' || (mark.startsWith('`') && after.includes('`'))) return false;
		open = mark;
		return true;
	});
}

// Whether the lines hold an "Acceptance criteria" heading with a checklist item under it,
// before the next heading of its level or above. A code block holds neither.
export function hasAcceptanceCriteria(lines: readonly string[]): boolean {
	const code = inCode(lines);
	let under: number | null = null;
	for (const [i, line] of lines.entries()) {
		if (code[i] === true) continue;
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
	const lines = body.replace(/\r\n/g, '\n').split('\n');
	const code = inCode(lines);
	let under: number | null = null;
	const found: string[] = [];
	for (const [i, line] of lines.entries()) {
		const criteria = code[i] === true ? null : CRITERIA.exec(line);
		const heading = code[i] === true ? null : HEADING.exec(line);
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
	const lines = text.split('\n');
	const code = inCode(lines);
	return lines.flatMap((line, i) => {
		if (code[i] === true || !CHECKBOX.test(line)) return [];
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

// What a Ticket or a Feature lacks against the contract, as data: a Hand-back comment says each as what to add or change (src/hand-back.ts).
export type ContractGap =
	| { readonly kind: 'criteria' }
	| { readonly kind: 'emptyLine'; readonly name: string }
	| { readonly kind: 'takes' }
	| { readonly kind: 'ready' }
	| { readonly kind: 'noTicket' }
	| { readonly kind: 'loop'; readonly tickets: readonly string[] }
	| { readonly kind: 'workflow'; readonly known: readonly string[] }
	| { readonly kind: 'blocked'; readonly blocker: string };

// One fault: as `nightjar doctor` words it, and what it is.
export interface ContractFault {
	readonly fault: string;
	readonly gap: ContractGap;
}

// What a Ticket's body lacks against the contract; none when it holds.
export function bodyFaults(body: string): ContractFault[] {
	const lines = body.replace(/\r\n/g, '\n').split('\n');
	const faults: ContractFault[] = [];
	if (!hasAcceptanceCriteria(lines)) {
		faults.push({
			fault:
				'It has no "Acceptance criteria" heading with a checklist under it; add the heading with "- [ ]" items.',
			gap: { kind: 'criteria' }
		});
	}
	// an empty Takes line is named by its own fault, which says what it takes
	for (const name of emptySettings(lines).filter((n) => !isTakes(n))) {
		faults.push({
			fault: `Its **${name}:** line has no value; give it one or leave the line out.`,
			gap: { kind: 'emptyLine', name }
		});
	}
	const takes = takesOf(body);
	if (takes !== null && 'fault' in takes) {
		faults.push({ fault: takes.fault, gap: { kind: 'takes' } });
	}
	return faults;
}

// What a Ticket's body lacks against the contract, each fault worded for a person; none when it holds.
export const ticketFaults = (body: string): string[] => bodyFaults(body).map((f) => f.fault);
