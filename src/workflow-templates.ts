// The Workflow templates Nightjar ships (GLOSSARY.md): each a plain Workflow entry in `templates/workflows/<name>.json` of Nightjar's own install, never the repo's, which a repo copies under `workflows` in its factory.json. Read once, as an install does not change under a running Nightjar.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseWorkflow, type Config } from './config.js';
import { PACKAGE_DIR } from './version.js';

type Workflow = NonNullable<Config['workflows']>[string];

export interface WorkflowTemplate {
	// the file's name without `.json`, the name a repo gives the entry under `workflows`
	readonly name: string;
	// the entry as factory.json loads it
	readonly workflow: Workflow;
	// the entry as the file holds it, keyed by its name and indented with tabs, ready to paste under `workflows`: `"qa": { … }`
	readonly entry: string;
}

// Where an install holds the templates, from src/ and dist/ alike.
const TEMPLATES_DIR = join(PACKAGE_DIR, 'templates', 'workflows');

// A template's entry keyed by its name: the object `{ "<name>": … }` without its own braces, each line one tab less, so it pastes as one entry of `workflows`.
export function entryText(name: string, value: unknown): string {
	const lines = JSON.stringify({ [name]: value }, null, '\t').split('\n');
	return lines
		.slice(1, -1)
		.map((line) => line.replace(/^\t/, ''))
		.join('\n');
}

// Each template in a folder, by name. A file that is not a Workflow factory.json would load is left out, so a broken one never takes the page down; the specs load every shipped one.
export function readTemplates(dir: string): WorkflowTemplate[] {
	let files: string[];
	try {
		files = readdirSync(dir).filter((file) => file.endsWith('.json'));
	} catch {
		return [];
	}
	const templates: WorkflowTemplate[] = [];
	for (const file of files.sort((a, b) => a.localeCompare(b))) {
		const name = file.slice(0, -'.json'.length);
		let value: unknown;
		try {
			value = JSON.parse(readFileSync(join(dir, file), 'utf8'));
		} catch {
			continue;
		}
		const workflow = parseWorkflow(value);
		if (workflow !== null) templates.push({ name, workflow, entry: entryText(name, value) });
	}
	return templates;
}

let cached: readonly WorkflowTemplate[] | null = null;

// The templates shipped with the running Nightjar, by name.
export function shippedTemplates(): readonly WorkflowTemplate[] {
	cached ??= readTemplates(TEMPLATES_DIR);
	return cached;
}
