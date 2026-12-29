// A repo's own Adapter, from the module factory.json names (docs/custom-adapters.md); one that falls short is refused at start.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CodeHost } from './code-host.js';
import { CONFIG_FILE, ConfigError } from './config.js';
import type { SignalNames } from './signals.js';
import { FEATURE_WRITER_METHODS, type Tracker } from './tracker.js';
import { why } from './say.js';

// What Nightjar hands the function that builds an adapter.
export interface AdapterContext {
	// the repo's root, which the module path is resolved from
	readonly root: string;
	// factory.json's `options` for this adapter, as written
	readonly options: Readonly<Record<string, unknown>>;
	// the name each Signal has on the Tracker
	readonly signals: SignalNames;
	// the name of the Nightjar mark, from factory.json's `mark`: what a Tracker's `addMark` adds
	readonly mark: string;
	// factory.json's `trusted`; left out, the Tracker's own default applies
	readonly trusted?: readonly string[];
}

// What a repo's own Tracker module exports as `createTracker`: it makes the Tracker from the context Nightjar hands it (docs/custom-adapters.md).
export type TrackerFactory = (context: AdapterContext) => Tracker | Promise<Tracker>;
// What a repo's own Code host module exports as `createCodeHost`: it makes the Code host from the context Nightjar hands it (docs/custom-adapters.md).
export type CodeHostFactory = (context: AdapterContext) => CodeHost | Promise<CodeHost>;

// The Tracker methods that stand alone: each may be left out, and is a function when it is there.
const LONE_METHODS = [
	'waitingOn',
	'featuresFrom',
	'assign',
	'trusts',
	'ticketCounts',
	'shelf',
	'statusNote',
	'closeFeature',
	'rewriteFeature',
	'account',
	'referenced',
	'explorations',
	'addMark',
	'mirrorStanding',
	'featureOf',
	'readMany',
	'carryingGo',
	'goGivenBy',
	'openItems',
	'closeItem'
] as const satisfies readonly (keyof Tracker)[];

// Typed as records, so a method added to an interface fails to compile until it is listed here.
// `loneIssues` is a flag and `owner` a login, not methods.
const TRACKER_METHODS: Record<
	Exclude<keyof Tracker, (typeof LONE_METHODS)[number] | 'loneIssues' | 'owner'>,
	true
> = {
	me: true,
	assignedFeatures: true,
	feature: true,
	standing: true,
	tickets: true,
	comments: true,
	addSignal: true,
	removeSignal: true,
	comment: true,
	reference: true
};

const CODE_HOST_METHODS: Record<
	Exclude<
		keyof CodeHost,
		| 'nightjarDrafts'
		| 'feedback'
		| 'reply'
		| 'answer'
		| 'openPulls'
		| 'publish'
		| 'conflicts'
		| 'botPulls'
		| 'pullState'
		| 'releaseState'
		| 'postReview'
		| 'questions'
		| 'mergedPulls'
		| 'mergedNightjarPulls'
		| 'commitChecks'
		| 'pushProtection'
		| 'attachEvidence'
		| 'markPull'
		| 'requestReview'
		| 'branchPrefixes'
	>,
	true
> = {
	push: true,
	openPull: true,
	createDraft: true,
	editBody: true,
	placeReferences: true,
	comment: true
};

const FEEDBACK_METHODS = ['feedback', 'reply'] as const;

export interface ModuleSpec {
	readonly path: string;
	readonly options?: Readonly<Record<string, unknown>> | undefined;
}

interface Kind {
	// the field in factory.json
	readonly field: 'tracker' | 'codeHost';
	readonly noun: string;
	readonly factory: string;
	readonly methods: readonly string[];
	// methods an adapter may leave out, but only all of them
	readonly optional?: readonly string[];
	// methods an adapter may leave out one by one
	readonly lone: readonly string[];
}

const TRACKER: Kind = {
	field: 'tracker',
	noun: 'Tracker',
	factory: 'createTracker',
	methods: Object.keys(TRACKER_METHODS),
	optional: FEATURE_WRITER_METHODS,
	lone: LONE_METHODS
};

const CODE_HOST: Kind = {
	field: 'codeHost',
	noun: 'Code host',
	factory: 'createCodeHost',
	methods: Object.keys(CODE_HOST_METHODS),
	lone: [
		'nightjarDrafts',
		'openPulls',
		'publish',
		'conflicts',
		'pullState',
		'releaseState',
		'postReview',
		'questions',
		'commitChecks',
		'pushProtection',
		'attachEvidence',
		'markPull',
		'requestReview',
		'mergedNightjarPulls'
	]
};

// An object's own fields, each of any type; a module's exports are one.
const isFields = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

export async function importModule(path: string, base: string): Promise<Record<string, unknown>> {
	const loaded: unknown = await import(/* @vite-ignore */ pathToFileURL(resolve(base, path)).href);
	// a module namespace is always an object; this only keeps the type honest
	return isFields(loaded) ? loaded : {};
}

async function build(kind: Kind, spec: ModuleSpec, context: AdapterContext): Promise<unknown> {
	const where = `${CONFIG_FILE}: ${kind.field}:`;
	let exports: Record<string, unknown>;
	try {
		exports = await importModule(spec.path, context.root);
	} catch (fault) {
		throw new ConfigError(`${where} cannot load ${spec.path}: ${why(fault)}`);
	}
	const factory = exports[kind.factory];
	if (typeof factory !== 'function') {
		throw new ConfigError(
			`${where} ${spec.path} does not export ${kind.factory}, a function that builds the ${kind.noun}`
		);
	}
	let built: unknown;
	try {
		// the module's factory, whatever it returns: what it returned is checked below
		built = await Reflect.apply(factory, undefined, [context]);
	} catch (fault) {
		throw new ConfigError(`${where} ${kind.factory} in ${spec.path} failed: ${why(fault)}`);
	}
	const have = isFields(built) ? built : {};
	const missing = kind.methods.filter((name) => typeof have[name] !== 'function');
	if (missing.length > 0) {
		throw new ConfigError(
			`${where} ${kind.factory} in ${spec.path} returned a ${kind.noun} without these methods: ${missing.join(', ')}`
		);
	}
	// the optional methods come all together or not at all
	const optional = kind.optional ?? [];
	const lacking = optional.filter((name) => typeof have[name] !== 'function');
	if (lacking.length > 0 && lacking.length < optional.length) {
		throw new ConfigError(
			`${where} ${kind.factory} in ${spec.path} returned a ${kind.noun} that makes Features without these methods: ${lacking.join(', ')}`
		);
	}
	// a lone optional method, left out or a function
	for (const lone of kind.lone) {
		if (have[lone] !== undefined && typeof have[lone] !== 'function') {
			throw new ConfigError(
				`${where} ${kind.factory} in ${spec.path} returned a ${kind.noun} whose ${lone} is not a function`
			);
		}
	}
	if (kind === CODE_HOST) {
		// feedback and reply come together or not at all
		const given = FEEDBACK_METHODS.filter((name) => have[name] !== undefined);
		const notFunctions = given.filter((name) => typeof have[name] !== 'function');
		if (notFunctions.length > 0) {
			throw new ConfigError(
				`${where} ${kind.factory} in ${spec.path} returned a ${kind.noun} whose ${notFunctions.join(' and ')} is not a function`
			);
		}
		if (given.length === 1) {
			const other = FEEDBACK_METHODS.find((name) => !given.includes(name));
			throw new ConfigError(
				`${where} ${kind.factory} in ${spec.path} returned a ${kind.noun} with ${given[0] ?? ''} but without ${other ?? ''}`
			);
		}
	}
	return built;
}

export async function trackerFromModule(
	spec: ModuleSpec,
	context: Omit<AdapterContext, 'options'>
): Promise<Tracker> {
	// eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- build checked the methods a Tracker needs; the rest of the module is a person's code, taken on trust
	return (await build(TRACKER, spec, { ...context, options: spec.options ?? {} })) as Tracker;
}

export async function codeHostFromModule(
	spec: ModuleSpec,
	context: Omit<AdapterContext, 'options'>
): Promise<CodeHost> {
	// eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- build checked the methods a Code host needs; the rest of the module is a person's code, taken on trust
	return (await build(CODE_HOST, spec, { ...context, options: spec.options ?? {} })) as CodeHost;
}
