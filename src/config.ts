// factory.json; schema/factory.schema.json is generated from the same definition.
import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { z } from 'zod';
import { DEFAULT_VIEWPORTS, PAGE_PATH } from './capture.js';
import { cronFault } from './cron.js';
import { DEFAULT_MARK, DEFAULT_SIGNAL_NAMES, RESERVED_NAMES, type SignalNames } from './signals.js';
import { why } from './say.js';
import { MAX_TAKES, MIN_TAKES, MODEL_NAME, WORKFLOW_TAKES_RULE } from './ticket-contract.js';
import { isOlder, packageVersion, RELEASE_VERSION } from './version.js';

// What `loadConfig` throws when `factory.json` is missing or wrong; its message says what to fix, in Nightjar's words.
export class ConfigError extends Error {}

export const CONFIG_FILE = 'factory.json';

const repo = z
	.string()
	.regex(/^[^/\s]+\/[^/\s]+$/, 'must be owner/name')
	.optional()
	.meta({ description: 'owner/name on GitHub; when left out, read from the origin remote' });

// What `tracker.reach` is when `factory.json` leaves it out: one run builds in the Home repo alone.
export const DEFAULT_REACH = 'repo';

const GitHubTracker = z
	.strictObject({
		type: z.literal('github'),
		repo,
		reach: z.enum(['repo', 'owner'], { error: 'must be "repo" or "owner"' }).optional().meta({
			description:
				'Which repos one run builds in: "repo" (the default) builds in the Home repo alone; "owner" lets one run build in every repo of the Home repo\'s owner that commits its own factory.json. Only the Home repo\'s value counts.'
		})
	})
	.meta({ description: 'GitHub Issues: a Feature is an issue with sub-issues, its Tickets' });

const missingOr = (what: string) => (issue: { input: unknown }) =>
	issue.input === undefined ? `missing: ${what}` : undefined;

const named = (what: string) => z.string({ error: missingOr(what) }).regex(/\S/, what);

const organization = named('name the organization')
	.regex(/^[^/\s:]+$/, 'the organization name alone, as in dev.azure.com/<organization>')
	.meta({ description: 'The organization, as in dev.azure.com/<organization>' });

const AzureDevOpsTracker = z
	.strictObject({
		type: z.literal('azure-devops'),
		organization,
		project: named('name the project').meta({ description: 'The project that holds the Features' }),
		featureType: named('name the work item type that plays the Feature').meta({
			description:
				'The work item type that plays the Feature, such as Feature, Epic or Product Backlog Item'
		}),
		ticketType: z
			.string()
			.regex(/\S/, 'name the work item type of a Ticket, or leave ticketType out')
			.optional()
			.meta({
				description:
					'The work item type nightjar create makes each Ticket as, such as User Story, Product Backlog Item or Issue. Left out, nightjar create makes no Tickets.'
			})
	})
	.meta({
		description:
			'Azure DevOps Boards: a Feature is a work item of featureType, its child work items its Tickets'
	});

const GitHubCodeHost = z
	.strictObject({
		type: z.literal('github'),
		repo,
		trustedChecks: z.array(z.string().regex(/\S/, 'a check app is empty')).optional().meta({
			description:
				'The slugs of the GitHub Apps whose failed checks on the pull request reach the agent as feedback, besides GitHub Actions, whose checks always do. A check from any other app is left out.'
		})
	})
	.meta({ description: 'GitHub: the branch is pushed to origin and a draft pull request opened' });

const AzureReposCodeHost = z
	.strictObject({
		type: z.literal('azure-devops'),
		organization,
		project: named('name the project').meta({ description: 'The project that holds the repo' }),
		repo: named('name the repo').meta({ description: 'The Git repo on Azure Repos, by name' }),
		trustedChecks: z.array(z.string().regex(/\S/, 'a check name is empty')).optional().meta({
			description:
				'The names whose failed statuses on the pull request reach the agent as feedback: the genre a service posts a status under, or the status name, or genre/name. Replaces the default, Azure Pipelines. A status from any other name is left out.'
		})
	})
	.meta({
		description:
			'Azure Repos: the branch is pushed to the repo and a draft pull request opened, signed in as for Azure DevOps Boards'
	});

// An Adapter the repo brings itself: a module (docs/custom-adapters.md) that builds the Tracker or Code host.
const adapterModule = (what: string) =>
	z
		.strictObject({
			type: z.literal('module'),
			path: z
				.string({ error: missingOr('name the module') })
				.regex(/\S/, 'name the module')
				.meta({
					description: `The module that builds the ${what}, as a path from the repo's root`
				}),
			options: z
				.record(z.string(), z.unknown())
				.optional()
				.meta({ description: 'Handed to the module as it is, for its own settings' })
		})
		.meta({ description: `A ${what} of the repo's own, built by a module` });

const modelField = z.string().regex(/\S/, 'a model is empty').optional();
const effortField = z.string().regex(/\S/, 'an effort is empty').optional();

const oneLine = (what: string) => z.string().regex(/^[^\r\n]*\S[^\r\n]*$/, `${what} is one line`);

// The Pull-check pass's limits when factory.json names none.
export const DEFAULT_PULL_CHECKS = { fixRounds: 2, fixUsd: 5, fixMinutes: 30 } as const;

// The Conflict fix's limits when factory.json names none: the Pull-check pass's money and minutes, and more rounds, as only fixes that worked count and a moving base alone uses them up.
export const DEFAULT_CONFLICTS = { ...DEFAULT_PULL_CHECKS, fixRounds: 6 } as const;

// How long after a draft opened Publish takes a head commit with no Pull checks as green, when factory.json's publish names none.
export const DEFAULT_NO_CHECKS_MINUTES = 10;

// How long a serve command may take to answer on its port, when factory.json's serveReadySeconds names none.
export const DEFAULT_SERVE_READY_SECONDS = 60;

// How long a serve command may take to answer on its port, in milliseconds.
export const serveReadyMs = (config: { readonly serveReadySeconds?: number | undefined }) =>
	(config.serveReadySeconds ?? DEFAULT_SERVE_READY_SECONDS) * 1000;

// Whether factory.json's publish switches Publish on: true, or an object with enabled true.
export const publishOn = (
	publish: boolean | { readonly enabled?: boolean | undefined } | undefined
) => publish === true || (typeof publish === 'object' && publish.enabled === true);

// How long Publish waits for a draft's first Pull checks, in milliseconds.
export const noChecksWaitMs = (
	publish: boolean | { readonly noChecksMinutes?: number | undefined } | undefined
) =>
	(typeof publish === 'object'
		? (publish.noChecksMinutes ?? DEFAULT_NO_CHECKS_MINUTES)
		: DEFAULT_NO_CHECKS_MINUTES) * 60_000;

// How many Review rounds a build gets when factory.json names none.
export const DEFAULT_REVIEW_FIX_ROUNDS = 3;

// The Preflight's caps when factory.json names none.
export const DEFAULT_PREFLIGHT = { usd: 1, minutes: 10 } as const;

// The Verifier session's caps when factory.json names none.
export const DEFAULT_VERIFIER = { usd: 2, minutes: 15 } as const;

// An Exploration's caps when factory.json names none.
export const DEFAULT_EXPLORE = { usd: 3, minutes: 20 } as const;

// What one Ticket's work may spend and run, and the rounds it and a pull request may get, when factory.json's limits names none.
export const DEFAULT_LIMITS = {
	ticketUsd: 15,
	ticketMinutes: 60,
	fixRounds: 3,
	questionRounds: 2,
	quickRounds: 2,
	feedbackRounds: 5
} as const;

// The Review's caps when factory.json names none; the Retro and the judge of a Ticket's Takes run on them too.
export const DEFAULT_REVIEW = { usd: 3, minutes: 10 } as const;

// How many Quick rounds one piece of work may get while its quickCheck is red, when limits.quickRounds names none.
export const QUICK_ROUNDS = DEFAULT_LIMITS.quickRounds;

// How many rounds a Step with an `until` runs when it names no maxRounds.
export const DEFAULT_ROUNDS = 3;

// The path after the @ of a Step prompt that names a file, else null.
export const promptFileOf = (prompt: string): string | null =>
	prompt.startsWith('@') ? prompt.slice(1).trim() : null;

// Whether a Step prompt's @path is relative and stays inside the repo.
function promptFileInside(prompt: string): boolean {
	const path = promptFileOf(prompt) ?? '';
	if (path === '' || /^([/\\]|[a-zA-Z]:)/.test(path)) return false;
	let depth = 0;
	for (const part of path.split(/[/\\]/)) {
		if (part === '..') depth -= 1;
		else if (part !== '' && part !== '.') depth += 1;
		if (depth < 0) return false;
	}
	return depth > 0;
}

const nameOf = (step: unknown): string =>
	typeof step === 'object' && step !== null && 'name' in step && typeof step.name === 'string'
		? step.name
		: '';

const Step = z
	.strictObject({
		name: oneLine('a Step name').meta({
			description: 'The name of the Step; its commit and the pull request body name it'
		}),
		prompt: z
			.string({ error: missingOr('give the Step a prompt') })
			.regex(/\S/, 'give the Step a prompt')
			.meta({
				description:
					'What the agent is told to do, such as "/some-skill critique"; it may name any skill. Starting with @, it is a path from the repo\'s root to a Markdown file that holds the prompt, such as "@factory/steps/design-review.md", read from the Feature\'s worktree when the Step runs; the path must stay inside the repo. Nightjar adds the rule that nobody is at the keyboard.'
			}),
		description: z.string().regex(/\S/, 'description is empty').optional().meta({
			description:
				"What the Step does, in plain words for a person; nightjar ui shows it on the Step's box. The agent is never given it"
		}),
		point: z
			.enum(['afterEachTicket', 'afterAllTickets'], {
				error: missingOr('say when the Step runs: afterEachTicket or afterAllTickets')
			})
			.meta({
				description:
					'afterEachTicket runs after each Ticket is built; afterAllTickets runs once, after every Ticket, before the review'
			}),
		model: modelField.meta({
			description: "The Step's own model; else its Workflow's model, else the default model"
		}),
		effort: effortField.meta({
			description: "The Step's own effort; else its Workflow's effort, else the default effort"
		}),
		budgetUsd: z.number().positive().optional().meta({
			description: "The most one run of the Step may cost in dollars; else a Ticket's budget"
		}),
		until: z.string().regex(/\S/, 'until is empty').optional().meta({
			description:
				'A condition in plain words. After each round the agent reports whether it holds, and Nightjar runs the Step again until it does or maxRounds is reached'
		}),
		maxRounds: z
			.number()
			.int()
			.min(1)
			.max(10)
			.optional()
			.meta({
				description: `The most rounds of a Step with an until; ${String(DEFAULT_ROUNDS)} when left out`
			})
	})
	.refine((step) => step.maxRounds === undefined || step.until !== undefined, {
		path: ['maxRounds'],
		error: 'maxRounds needs an until'
	})
	.refine((step) => promptFileOf(step.prompt) === null || promptFileInside(step.prompt), {
		path: ['prompt'],
		error: (issue) =>
			`the prompt of the Step "${nameOf(issue.input)}" must be @ and a path inside the repo, such as @factory/steps/x.md, not absolute and not leaving the repo`
	});

const Viewport = z.strictObject({
	name: z
		.string()
		.regex(/^[a-z0-9-]+$/, 'a viewport name is lowercase letters, digits and -')
		.meta({ description: "The viewport's name, in each screenshot's file name, such as phone" }),
	width: z.number().int().min(200).max(4000).meta({ description: 'Its width in pixels' }),
	height: z.number().int().min(200).max(4000).meta({ description: 'Its height in pixels' })
});

const Capture = z
	.strictObject({
		paths: z
			.array(
				z
					.string()
					.regex(
						PAGE_PATH,
						'a page is a path on the served app such as /settings: one / first, no whitespace'
					)
			)
			.default([])
			.meta({
				description:
					'Paths on the served app to capture on every build, such as "/" or "/settings"; each Ticket\'s Session may name more'
			}),
		viewports: z
			.array(Viewport)
			.min(1, 'list a viewport at least')
			.refine((all) => new Set(all.map((v) => v.name)).size === all.length, {
				error: 'a viewport name is used twice'
			})
			.default(() => DEFAULT_VIEWPORTS.map((v) => ({ ...v })))
			.meta({
				description:
					'The screen sizes each page is captured at; desktop (1280×800) and phone (390×844) when left out'
			}),
		changed: z
			.array(
				z
					.string()
					.regex(/\S/, 'a glob is empty')
					.refine((glob) => !isAbsolute(glob), "a glob is relative to the repo's root")
			)
			.min(1, 'list a glob at least, or leave changed out')
			.optional()
			.meta({
				description:
					'Globs relative to the repo\'s root, such as ["src/ui/**", "src/**/*.css"], naming the files of the app\'s UI: Nightjar captures only when the Feature changes one. Left out, every build captures.'
			})
	})
	.meta({
		description:
			"Screenshots of the app serve runs, taken once a Feature's Tickets are built and checked, in the machine's own Chrome or Chromium: the Review reads them and the draft pull request shows them. Needs serve."
	});

const Workflow = z
	.strictObject({
		description: oneLine('description').optional().meta({
			description:
				'One line on what the Workflow is for and when to pick it. Nightjar never acts on it and the agent is never given it: it is for the person, /nightjar:feature and the nightjar ui Workflows page'
		}),
		prompt: z.string().regex(/\S/, 'prompt is empty').optional().meta({
			description:
				"Text added to the build Session's instructions for each Ticket of a Feature that picks the Workflow, such as how to build a bug fix. A Workflow with a prompt may have no Steps."
		}),
		output: z.literal('note', { error: 'output can only be "note"' }).optional().meta({
			description:
				'"note": each Ticket\'s Session may write only a note under docs/research/, never code, and the Feature ends handed to a person to read it. Left out, the Workflow builds code.'
		}),
		steps: z
			.array(Step, { error: missingOr('list the Steps') })
			.refine((steps) => new Set(steps.map((s) => s.name)).size === steps.length, {
				error: 'a Step name is used twice'
			})
			.default([]),
		serve: z.string().regex(/\S/, 'serve is empty').optional().meta({
			description:
				"A command started in the background in the worktree before the Workflow's Steps and stopped after them, such as a dev server. It reads its port from the variables of ports.env, so it needs ports."
		}),
		allowedCommands: z
			.array(z.string().regex(/\S/, 'an allowed command is empty'))
			.optional()
			.meta({
				description:
					"Commands the Workflow's Steps may run besides the top-level allowedCommands, as Bash permission patterns without Bash( )"
			}),
		allowedTools: z.array(z.string().regex(/\S/, 'an allowed tool is empty')).optional().meta({
			description:
				"Tools the Workflow's Steps may use besides the usual ones, as Claude Code permission rules. Committing, pushing, switching branches, the outside network and gh stay denied."
		}),
		localNetwork: z.boolean().optional().meta({
			description: "true lets the Workflow's Steps reach localhost, and nothing else on the network"
		}),
		takes: z
			.union(
				[
					z.number().int().min(MIN_TAKES).max(MAX_TAKES),
					z.array(z.string().regex(MODEL_NAME)).min(MIN_TAKES).max(MAX_TAKES)
				],
				{ error: `takes ${WORKFLOW_TAKES_RULE}` }
			)
			.optional()
			.meta({
				description:
					"Builds each Ticket of a Feature on the Workflow more than once, as a Ticket's **Takes:** line does: a number from 2 to 4 gives that many Takes on the Ticket's own model, and a list of 2 to 4 models gives one Take on each. A Ticket's own **Takes:** line wins (**Takes:** 1 builds it once), and its **Model:** line wins over a list of models. Left out, the Workflow's Tickets are built once. Not with output \"note\"."
			}),
		model: modelField.meta({
			description:
				"The model a Feature on the Workflow builds on, in place of the top-level model: its Tickets, Steps, Feedback rounds, Pull-check fixes and Conflict fixes. --model, a Ticket's **Model:** line and a Step's own model win over it; the Review, the judge and the Preflight never run on it"
		}),
		effort: effortField.meta({
			description:
				"The effort a Feature on the Workflow builds on, in place of the top-level effort, as model is. --effort, a Ticket's **Effort:** line and a Step's own effort win over it"
		}),
		capture: Capture.optional()
	})
	.refine((w) => w.steps.length > 0 || w.prompt !== undefined, {
		path: ['steps'],
		error: 'a Workflow needs at least one Step or a prompt'
	})
	.refine((w) => w.capture === undefined || w.serve !== undefined, {
		path: ['capture'],
		error: 'capture needs serve, the command that runs the app to capture'
	})
	.refine((w) => w.capture === undefined || w.output !== 'note', {
		path: ['capture'],
		error: 'a Workflow with output "note" builds no app to capture'
	})
	.refine((w) => w.takes === undefined || w.output === undefined, {
		path: ['takes'],
		error: 'a Workflow with output "note" writes a note, not code, so it takes no Takes'
	})
	.meta({
		description:
			'A named list of Steps, and a prompt for each Ticket, that a Feature picks with a **Workflow:** line'
	});

// One Workflow entry, as factory.json loads it under `workflows`; null when it would not load there. The Workflows page reads the shipped Workflow templates through it.
export function parseWorkflow(value: unknown): z.infer<typeof Workflow> | null {
	const parsed = Workflow.safeParse(value);
	return parsed.success ? parsed.data : null;
}

// How many Features a Source makes in a day when it names no maxPerDay.
export const DEFAULT_MAX_PER_DAY = 3;

// A cron time of five fields, or @daily or @weekly; each field is numbers, ranges, lists, * and steps.
const CRON = /^(?:@daily|@weekly|(?:[\d*][\d*/,-]*\s+){4}[\d*][\d*/,-]*)$/;

// a Source is named in the marker on its Features, so its name holds no space
const SOURCE_NAME = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

// the Source types intake fires from a cron time
const timed = (type: string) =>
	type === 'schedule' || type === 'botPulls' || type === 'alertmanager';

// the variable name a Source reads a secret or a token from
const VARIABLE = /^[A-Za-z_][A-Za-z0-9_]*$/;

const Source = z
	.strictObject({
		type: z
			.enum(['schedule', 'webhook', 'sentry', 'botPulls', 'alertmanager'], {
				error: missingOr('name the type: schedule, webhook, sentry, botPulls or alertmanager')
			})
			.meta({
				description:
					"schedule fires from a cron time, webhook takes a signed webhook of the Standard Webhooks scheme, sentry takes a Sentry alert, botPulls reads the red pull requests of a dependency bot at a cron time, alertmanager reads Alertmanager's firing alert groups at a cron time"
			}),
		cron: z
			.string()
			.regex(CRON, 'five cron fields such as "0 6 * * 1", or @daily or @weekly')
			.optional()
			.meta({
				description:
					"When a schedule fires, or a botPulls or alertmanager Source reads, in the machine's local time zone: five cron fields, @daily or @weekly. A schedule, a botPulls and an alertmanager Source need it; a webhook has none."
			}),
		url: z
			.string()
			.regex(
				/^https?:\/\/[^\s/?#@]+(?:\/[^\s?#]*)?$/,
				'an http or https address, with no query and no user or password in it; the token goes in tokenEnv'
			)
			.optional()
			.meta({
				description:
					"For alertmanager: Alertmanager's base URL, the address its /api/v2 hangs off, such as https://grafana.example.com/api/alertmanager/abc123 through Grafana's proxy, where abc123 is the uid of Grafana's Alertmanager data source. An alertmanager Source needs it."
			}),
		tokenEnv: z.string().regex(VARIABLE, 'not a valid variable name').optional().meta({
			description:
				'For alertmanager: the environment variable that holds the read-only token, sent as a bearer token; the token is never in factory.json. An alertmanager Source needs it.'
		}),
		receiver: z.string().regex(/\S/, 'a receiver is empty').optional().meta({
			description:
				'For alertmanager: a pattern the receiver Alertmanager routes an alert group to must match, such as critical. An alertmanager Source needs it, matchers, or both.'
		}),
		matchers: z
			.array(z.string().regex(/\S/, 'a matcher is empty'))
			.min(1, 'name a matcher at least')
			.optional()
			.meta({
				description:
					'For alertmanager: Alertmanager label matchers an alert group must match, such as ["namespace=\\"shop\\"", "severity=~\\"critical|warning\\""]. An alertmanager Source needs them, a receiver, or both.'
			}),
		branchPrefixes: z
			.array(
				z
					.string()
					.regex(/^[^\s~^:?*[\\]+$/, 'a branch prefix is empty or holds what a branch name cannot')
			)
			.min(1, 'name a branch prefix at least')
			.optional()
			.meta({
				description:
					'For botPulls: the branches a dependency bot opens its pull requests from, such as ["dependabot/", "renovate/"]. A botPulls Source needs them.'
			}),
		template: named('name the template').meta({
			description:
				"A Feature file as a path from the repo's root, or the name of a template Nightjar ships, such as sentry or weekly-deps"
		}),
		key: z.string().regex(/\S/, 'a key is empty').optional().meta({
			description:
				'A path into the payload, such as data.event.issue_id, that says when two events are the same; while a Feature with the same key is open, no new one is made'
		}),
		secretEnv: z.string().regex(VARIABLE, 'not a valid variable name').optional().meta({
			description:
				'The environment variable that holds the webhook secret; the secret is never in factory.json'
		}),
		maxPerDay: z
			.number()
			.int()
			.min(1)
			.optional()
			.meta({
				description: `The most Features the Source makes in a day; ${String(DEFAULT_MAX_PER_DAY)} when left out`
			}),
		go: z.boolean().optional().meta({
			description:
				'true gives each Feature the Go, assigned to the owner. Left out, the Go stays with a person. Needs an owner.'
		}),
		owner: z.string().regex(/\S/, 'an owner is empty').optional().meta({
			description:
				'The login a Feature with the Go is assigned to; the Tracker must trust them (on Azure DevOps, a sign-in name such as ann@contoso.com)'
		})
	})
	.refine((s) => !timed(s.type) || s.cron !== undefined, {
		path: ['cron'],
		error:
			'missing: a schedule, a botPulls or an alertmanager Source needs the cron time it fires at'
	})
	.refine((s) => timed(s.type) || s.cron === undefined, {
		path: ['cron'],
		error: 'only a schedule, a botPulls or an alertmanager Source has a cron time'
	})
	.refine((s) => s.type !== 'alertmanager' || s.url !== undefined, {
		path: ['url'],
		error: "missing: an alertmanager Source names Alertmanager's base URL"
	})
	.refine((s) => s.type !== 'alertmanager' || s.tokenEnv !== undefined, {
		path: ['tokenEnv'],
		error: 'missing: an alertmanager Source names the variable that holds its token'
	})
	.refine(
		(s) => s.type !== 'alertmanager' || s.receiver !== undefined || s.matchers !== undefined,
		{
			path: ['receiver'],
			error:
				'missing: an alertmanager Source names a receiver, matchers, or both, so it never takes every alert'
		}
	)
	.refine((s) => s.type !== 'alertmanager' || s.key === undefined, {
		path: ['key'],
		error: "an alertmanager Source's key is its alert group's receiver and labels; take key off"
	})
	.superRefine((s, ctx) => {
		if (s.type === 'alertmanager') return;
		for (const key of ['url', 'tokenEnv', 'receiver', 'matchers'] as const) {
			if (s[key] !== undefined) {
				ctx.addIssue({
					code: 'custom',
					path: [key],
					message: `only an alertmanager Source has ${key}`
				});
			}
		}
	})
	.refine((s) => s.type !== 'botPulls' || s.branchPrefixes !== undefined, {
		path: ['branchPrefixes'],
		error: 'missing: a botPulls Source names the branch prefixes its bot opens pull requests from'
	})
	.refine((s) => s.type === 'botPulls' || s.branchPrefixes === undefined, {
		path: ['branchPrefixes'],
		error: 'only a botPulls Source has branch prefixes'
	})
	.superRefine((s, ctx) => {
		// the pattern refuses the shape; what it lets through, such as minute 61, is read here
		const fault = s.cron === undefined || !CRON.test(s.cron) ? null : cronFault(s.cron);
		if (fault !== null) ctx.addIssue({ code: 'custom', path: ['cron'], message: fault });
	})
	.refine((s) => s.go !== true || s.owner !== undefined, {
		path: ['owner'],
		error: 'missing: a Source with "go": true names the owner it assigns each Feature to'
	})
	.meta({
		description:
			'Makes Features with nobody writing them: a schedule or a signed webhook, each from a template. nightjar intake runs it.'
	});

const RESERVED: readonly string[] = RESERVED_NAMES;

const signalName = (fallback: string, what: string) =>
	z
		.string()
		.regex(/\S/, 'a Signal name is empty')
		.refine((name) => !RESERVED.includes(name.trim().toLowerCase()), {
			error: 'this is a triage role; Nightjar never reads or sets it'
		})
		.default(fallback)
		.meta({ description: what });

const Signals = z
	.strictObject({
		go: signalName(
			DEFAULT_SIGNAL_NAMES.go,
			'The Go: put on a Feature assigned to you to have it built. Give it the name of ready to use one mark for both'
		),
		ready: signalName(DEFAULT_SIGNAL_NAMES.ready, 'A Ticket that is ready to be built'),
		working: signalName(DEFAULT_SIGNAL_NAMES.working, 'Nightjar is working on it'),
		needsInfo: signalName(DEFAULT_SIGNAL_NAMES.needsInfo, 'Nightjar needs an answer to go on'),
		human: signalName(DEFAULT_SIGNAL_NAMES.human, 'A person has to take it from here'),
		explore: signalName(
			DEFAULT_SIGNAL_NAMES.explore,
			'The explore Signal: put on any open issue assigned to you to have it investigated and its cause written up, without building'
		)
	})
	.refine(
		(s) =>
			[s.go, s.ready, s.working, s.needsInfo, s.human].every(
				(name) => name.trim().toLowerCase() !== s.explore.trim().toLowerCase()
			),
		{ path: ['explore'], error: 'this name is another Signal’s; explore needs a mark of its own' }
	)
	.prefault({})
	.meta({
		description:
			'The name each Signal has on a Tracker: a label on GitHub, a tag on Azure DevOps. Leave out the ones you do not rename. needs-triage and wontfix are refused.'
	});

// A line pattern as a string; `group` asks for a capture group, which holds the name the line gives.
const linePattern = (group: boolean) =>
	z.string().superRefine((text, ctx) => {
		try {
			const re = new RegExp(text);
			// adding an empty alternative makes exec('') match, and its length is 1 plus the groups
			if (group && new RegExp(`${re.source}|`).exec('')?.length === 1) {
				ctx.addIssue({ code: 'custom', message: 'needs a group (...) around the name' });
			}
		} catch {
			ctx.addIssue({ code: 'custom', message: 'is not a regular expression' });
		}
	});

const Gate = z
	.strictObject({
		failingTest: linePattern(true).optional().meta({
			description:
				'A regular expression, tried on each line of the check output and of each red stage log, whose first group names a failing test. Left out, a line of the form "FAIL name" matches.'
		}),
		ignore: linePattern(false).optional().meta({
			description:
				'A regular expression for lines that say nothing about why the check is red, such as notes about slow tests; they are left out of the report'
		}),
		loadFailure: linePattern(true).optional().meta({
			description:
				'A regular expression, tried on each failing test name the gate reads, that matches a file failing to load rather than a test failing; its first group is the file. The Proof run does not count such a name as proof. Left out, Vitest\'s "x.spec.ts [ x.spec.ts ]" matches.'
		}),
		stages: z
			.strictObject({
				red: linePattern(true).meta({
					description:
						'A regular expression, tried on each line of the check output, whose first group names a red stage'
				}),
				log: z
					.string()
					.refine((path) => path.includes('{stage}'), 'needs {stage}, the name of the stage')
					.refine(
						(path) => !path.startsWith('/') && !path.split('/').includes('..'),
						'must stay inside the worktree'
					)
					.optional()
					.meta({
						description:
							'Where a red stage leaves its whole log, relative to the worktree, with {stage} for its name; its failing tests join the report'
					})
			})
			.optional()
			.meta({
				description:
					'How to find the red stages when the check is split into stages. Left out, the report names none.'
			})
	})
	.meta({
		description:
			'What the report on a red check holds, so that the fix rounds and the pull request name every failing test and not only the end of the output'
	});

// A Survey's list of globs, each relative to the repo's root.
const surveyGlobs = (kind: string, description: string) =>
	z
		.array(
			z
				.string()
				.regex(/\S/, 'a glob is empty')
				.refine((glob) => !isAbsolute(glob), "a glob is relative to the repo's root")
		)
		.min(1, `list a ${kind} glob at least, or leave it out`)
		.optional()
		.meta({ description });

// Where a `tests` entry's command takes the test files to run.
export const PROOF_FILES = '{files}';

// A glob of the repo's files, from its root.
const repoGlob = (what: string) =>
	z
		.string()
		.regex(/\S/, `a ${what} glob is empty`)
		.refine((g) => !isAbsolute(g) && !g.split(/[\\/]/).includes('..'), {
			error: (issue) =>
				`a ${what} glob must lie inside the repo, not absolute and not leaving it: ${JSON.stringify(issue.input)}`
		});

// One runner's test files and the command that runs some of them (src/proof.ts).
const TestsEntry = z
	.strictObject({
		files: z
			.array(repoGlob('test file'), { error: missingOr('list the globs of the test files') })
			.min(1, 'list at least one glob of test files')
			.meta({
				description:
					'Globs of the test files this entry runs, from the repo root, such as "src/**/*.spec.ts"'
			}),
		run: z
			.string({ error: missingOr('name the command that runs the test files') })
			.regex(/\S/, 'name the command that runs the test files')
			.refine((command) => command.includes(PROOF_FILES), {
				error: `needs ${PROOF_FILES}, where the test files to run go`
			})
			.meta({
				description: `The shell command that runs some of these test files, with ${PROOF_FILES} where they go: each file quoted for the shell and relative to the worktree's root, such as "npx vitest run ${PROOF_FILES}". It runs as the check does, in the check's environment with the reserved ports, and its output is read with gate.`
			}),
		support: z.array(repoGlob('support file')).optional().meta({
			description:
				'Globs of the files a test needs beside it, such as fixtures, stand-ins and page objects: each one the Feature changed is copied onto the base with the tests. A Ticket that changes only test and support files gets no Proof run.'
		})
	})
	.meta({ description: 'One runner: its test files and the command that runs them' });

// The zod schema of `factory.json`, which `loadConfig` reads it with and `schema/factory.schema.json` is written from.
export const ConfigSchema = z
	.strictObject({
		$schema: z.string().optional(),
		nightjar: z
			.string()
			.regex(RELEASE_VERSION, 'must be a plain version such as "0.9.3" (three numbers, no range)')
			.optional()
			.meta({
				description:
					'The lowest Nightjar version this file needs, as X.Y.Z. A Nightjar older than it stops at the config check and says so. `nightjar init` writes the version that wrote the file.'
			}),
		tracker: z
			.discriminatedUnion('type', [GitHubTracker, AzureDevOpsTracker, adapterModule('Tracker')], {
				error: missingOr('name the Tracker')
			})
			.meta({ description: 'Where the Features and Tickets live' }),
		codeHost: z
			.discriminatedUnion(
				'type',
				[GitHubCodeHost, AzureReposCodeHost, adapterModule('Code host')],
				{
					error: missingOr('name the Code host')
				}
			)
			.meta({ description: 'Where the branch is pushed and the draft pull request opened' }),
		check: z
			.string({ error: missingOr('name the command that checks the work') })
			.regex(/\S/, 'name the command that checks the work')
			.meta({
				description:
					'The shell command that checks the work in the worktree, run after each Ticket; it fails with a non-zero exit'
			}),
		quickCheck: z
			.string()
			.regex(/\S/, 'name the quick command, or leave quickCheck out')
			.optional()
			.meta({
				description: `A fast, static shell command, such as a typecheck or lint, that runs outside the sandbox after each Session, before the check. It may change files, as a formatter does: the check runs on what it leaves, and the commit holds it. When it fails, Nightjar resumes the Session in a Quick round with its output and skips the check that time; after limits.quickRounds Quick rounds (${String(QUICK_ROUNDS)} when left out) the check runs anyway. Left out, the check runs alone.`
			}),
		gate: Gate.optional(),
		tests: z.array(TestsEntry).optional().meta({
			description:
				"The repo's test files and how to run some of them, one entry per runner. After a Ticket's check is green, Nightjar runs the test files the Ticket added or changed on the base commit, outside the sandbox, and the draft pull request says which fail there (proven) and which pass without the change (not proven). It does the same with the test files a Review round added or changed, before the next Review. A file two entries match goes to the first. Left out, no Proof run."
		}),
		tripwires: z
			.array(repoGlob('tripwire'), { error: missingOr('list the globs of the guarded files') })
			.min(1, 'list a tripwire glob at least, or leave tripwires out')
			.optional()
			.meta({
				description:
					"Globs of the repo's own guarded files, from the repo root, such as \"migrations/**\". A change to one that neither the Feature nor a Ticket names holds the Feature for a person (a Tripwire). They add to Nightjar's own guarded files, such as the check's config, the CI workflows and factory.json, and never remove from them."
			}),
		allowedCommands: z
			.array(z.string().regex(/\S/, 'an allowed command is empty'), {
				error: missingOr('list the commands the agent may run')
			})
			.meta({
				description:
					'The commands the agent may run, as Claude Code Bash permission patterns without Bash( ), such as "make test" or "make lint *". Committing, pushing, switching branches, the network and gh stay denied.'
			}),
		rules: z.string().regex(/\S/, 'a rules file path is empty').optional().meta({
			description:
				'A text file, relative to the repo root, whose text is added to the agent prompt. Conventions normally live in CLAUDE.md or AGENTS.md.'
		}),
		plugins: z
			.array(
				z
					.string()
					.regex(/\S/, 'a plugin directory is empty')
					.refine((p) => !isAbsolute(p) && !p.split(/[\\/]/).includes('..'), {
						error: 'a plugin directory must lie inside the repo'
					})
			)
			.optional()
			.meta({
				description:
					'Plugin directories, relative to the repo root, that every session loads (claude --plugin-dir). A restricted session ignores the repo\'s own .claude/skills, so a skill a Workflow Step names as /skill must come from one: [".claude"] loads the skills committed in .claude/skills.'
			}),
		model: modelField.meta({
			description:
				"The default model of every session; a Workflow's model, then a Ticket's **Model:** line, override it, and --model overrides all"
		}),
		effort: effortField.meta({
			description:
				"The default effort of every session; a Workflow's effort, then a Ticket's **Effort:** line, override it, and --effort overrides all"
		}),
		review: z
			.strictObject({
				enabled: z
					.boolean()
					.optional()
					.meta({ description: 'false switches the review off; on by default' }),
				model: modelField.meta({
					description: "The review session's own model; else the default model"
				}),
				effort: effortField.meta({
					description: "The review session's own effort; else the default effort"
				}),
				standards: z.string().regex(/\S/, 'a standards file path is empty').optional().meta({
					description:
						'The coding standards the review holds the diff to: a text file, relative to the repo root, read from the base branch. Left out, CODING_STANDARDS.md when the base branch has one, else none. A file named here that the checkout lacks stops Nightjar at start, and one the base branch lacks fails the Review.'
				}),
				fixRounds: z
					.number()
					.int()
					.min(0)
					.max(5)
					.optional()
					.meta({
						description: `How many Review rounds a build gets: on a complete Feature, while the review says changes, a Session fixes what it found and the review runs again. ${String(DEFAULT_REVIEW_FIX_ROUNDS)} when left out; 0 keeps the review advisory`
					}),
				usd: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most the review may cost in dollars, and the Retro and the judge of a Ticket's Takes too; ${String(DEFAULT_REVIEW.usd)} when left out. A Review round spends as a Ticket does`
					}),
				minutes: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most minutes the review may run, and the Retro and the judge of a Ticket's Takes too; ${String(DEFAULT_REVIEW.minutes)} when left out`
					})
			})
			.optional()
			.meta({
				description:
					'The read-only review of the whole diff, run before the draft pull request opens'
			}),
		limits: z
			.strictObject({
				ticketUsd: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most one Ticket's build may cost in dollars, its fix rounds and Quick rounds too (each of its Takes has its own); also the cap of each Review round, Feedback round and Step with no budgetUsd. ${String(DEFAULT_LIMITS.ticketUsd)} when left out. Your own dailyUsd still bounds the day`
					}),
				ticketMinutes: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most minutes one Ticket's build may run, its fix rounds too; also each Review round's and Feedback round's. ${String(DEFAULT_LIMITS.ticketMinutes)} when left out`
					}),
				fixRounds: z
					.number()
					.int()
					.min(0)
					.max(10)
					.optional()
					.meta({
						description: `How many fix rounds a red check gets after a build Session, a Review round, a Feedback round or a Step; ${String(DEFAULT_LIMITS.fixRounds)} when left out. 0 hands a red check to a person at once`
					}),
				questionRounds: z
					.number()
					.int()
					.min(0)
					.max(10)
					.optional()
					.meta({
						description: `How many times a Ticket may be handed back with questions and built again before it goes to a person; ${String(DEFAULT_LIMITS.questionRounds)} when left out`
					}),
				quickRounds: z
					.number()
					.int()
					.min(0)
					.max(10)
					.optional()
					.meta({
						description: `How many Quick rounds one piece of work gets while quickCheck is red, before the check runs anyway; ${String(DEFAULT_LIMITS.quickRounds)} when left out`
					}),
				feedbackRounds: z
					.number()
					.int()
					.min(0)
					.max(50)
					.optional()
					.meta({
						description: `How many automatic Feedback rounds requests for changes may start on one pull request, after which only a Go starts another; ${String(DEFAULT_LIMITS.feedbackRounds)} when left out`
					})
			})
			.optional()
			.meta({
				description:
					"What a Ticket's work may spend and run, and how many rounds of each kind Nightjar gives it before a person looks. Each key left out keeps its default"
			}),
		preflight: z
			.strictObject({
				enabled: z.boolean().optional().meta({
					description:
						'true has the Preflight run before the first Ticket of each Feature is built; off by default'
				}),
				usd: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most the Preflight may cost in dollars; ${String(DEFAULT_PREFLIGHT.usd)} when left out`
					}),
				minutes: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most minutes the Preflight may run; ${String(DEFAULT_PREFLIGHT.minutes)} when left out`
					}),
				model: modelField.meta({
					description: "The Preflight session's own model; else the default model"
				}),
				effort: effortField.meta({
					description: "The Preflight session's own effort; else the default effort"
				})
			})
			.optional()
			.meta({
				description:
					"A read-only session, in the sandbox, that reads a Feature, its Tickets and the repo before the first Ticket is built and says whether the Feature's sessions can build it there. One that gives no answer lets the build go on, and the draft pull request says why."
			}),
		verifier: z
			.strictObject({
				enabled: z.boolean().optional().meta({
					description:
						'true has the Verifier write and run a spec for each acceptance criterion before the Review; off by default. It runs the specs with the `tests` entries, so it needs `tests`'
				}),
				usd: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most the Verifier session may cost in dollars; ${String(DEFAULT_VERIFIER.usd)} when left out`
					}),
				minutes: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most minutes the Verifier session may run; ${String(DEFAULT_VERIFIER.minutes)} when left out`
					}),
				model: modelField.meta({
					description: "The Verifier session's own model; else the default model"
				}),
				effort: effortField.meta({
					description: "The Verifier session's own effort; else the default effort"
				})
			})
			.optional()
			.meta({
				description:
					"A session that never saw the build, which writes a spec for each acceptance criterion a test can show, from the Tickets alone. Nightjar runs each spec itself, outside the sandbox, on the base commit and on the branch, and throws it away: red on the base and green on the branch is met, green on both is not verified, red on the branch is not met, and a criterion with no spec is not verified. A not met criterion keeps the Review at changes. The draft pull request's Review section names each spec and its result."
			}),
		survey: z
			.strictObject({
				sourceFiles: surveyGlobs(
					'source',
					'Globs relative to the repo\'s root, such as ["src/**/*.ts"], naming the source files a Survey lists as untested when no test file names them. Left out, Nightjar guesses from common extensions, and the Survey says it guessed.'
				),
				testFiles: surveyGlobs(
					'test',
					'Globs relative to the repo\'s root, such as ["**/*.spec.ts"], naming the test files a Survey looks in for a source file\'s name. Left out, Nightjar guesses from common test names, and the Survey says it guessed.'
				)
			})
			.optional()
			.meta({
				description:
					"What nightjar survey's untested list counts as source and as tests, so no guess about the repo's language decides it"
			}),
		explore: z
			.strictObject({
				usd: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most an Exploration may cost in dollars; ${String(DEFAULT_EXPLORE.usd)} when left out`
					}),
				minutes: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most minutes an Exploration may run; ${String(DEFAULT_EXPLORE.minutes)} when left out`
					}),
				serve: z.string().regex(/\S/, 'serve is empty').optional().meta({
					description:
						"A command started in the background in an Exploration's worktree before its Session and stopped after it, such as a dev server, which the Session may then reach on localhost. It reads its port from the variables of ports.env, so it needs ports."
				})
			})
			.optional()
			.meta({
				description:
					'An Exploration: one Session, in the sandbox and in a worktree thrown away after it, that investigates an issue carrying the explore Signal and posts its cause as one comment, building nothing'
			}),
		signals: Signals,
		mark: z
			.string()
			.regex(/\S/, 'the mark name is empty')
			.refine((name) => !RESERVED.includes(name.trim().toLowerCase()), {
				error: 'this is a triage role; Nightjar never reads or sets it'
			})
			.default(DEFAULT_MARK)
			.meta({
				description: `The Nightjar mark: the label (GitHub) or tag (Azure DevOps) Nightjar puts on each Feature a build takes and on each draft pull request it opens, so you can filter for Nightjar's work. It never comes off and Nightjar never reads it; it is no Signal. "${DEFAULT_MARK}" when left out. needs-triage, wontfix and the name of any Signal are refused.`
			}),
		issueStatus: z.boolean().default(false).meta({
			description:
				"true has Nightjar write each Feature's Standing to the Tracker's own status as it changes (GitHub's issue status: Todo, In progress, In review), as a mirror for people. Nightjar never reads it back and never writes a status that closes the item. false when left out"
		}),
		workflows: z.record(oneLine('a Workflow name'), Workflow).optional().meta({
			description:
				'Work a repo adds to the build loop, by name. A Feature picks one with a **Workflow:** line; Nightjar still keeps the branch, the commits, the Signals and the pull request.'
		}),
		sources: z
			.record(z.string().regex(SOURCE_NAME, 'a Source name is letters, digits, _, . and -'), Source)
			.optional()
			.meta({
				description:
					'Where Features come from besides a person, by name. nightjar intake receives their webhooks and fires their schedules, and makes each Feature on the Tracker; it never builds.'
			}),
		defaultWorkflow: z.string().regex(/\S/, 'defaultWorkflow is empty').optional().meta({
			description: 'The Workflow of a Feature without a **Workflow:** line; none when left out'
		}),
		trusted: z.array(z.string().regex(/\S/, 'a trusted login is empty')).optional().meta({
			description:
				"The logins whose comments reach the agent, and whose Go on a Ticket a run moves to its Feature and builds (on Azure DevOps, sign-in names such as ann@contoso.com). When set, it replaces the Tracker default (GitHub: write access; Azure DevOps: the project's Contributors group); leave it out to keep the default."
		}),
		// worktree setup and reserved ports (N5)
		branchPrefix: z
			.string()
			.regex(
				/^[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*\/$/,
				'one or more names of letters, digits, dots, dashes and underscores, each ending in a slash, such as nightjar/'
			)
			.refine((p) => !p.includes('..') && !/\.\//.test(p), 'no name may end in a dot or hold ..')
			.optional()
			.meta({
				description:
					'What every branch Nightjar builds on starts with, ending in a slash, such as "nightjar/"; "factory/" when left out. Branches under factory/ stay Nightjar\'s after a change, so a draft opened before it is still found and its Feature built on'
			}),
		serveReadySeconds: z
			.number()
			.positive()
			.optional()
			.meta({
				description: `How long a Workflow's or explore's serve command may take to answer on its port before the Step or Exploration fails; ${String(DEFAULT_SERVE_READY_SECONDS)} when left out`
			}),
		setup: z.string().regex(/\S/, 'name the setup command, or leave setup out').optional().meta({
			description:
				'The shell command run once in each new worktree, before the first session, such as one that installs dependencies. When it fails, the Feature stops with a comment saying why. Left out, nothing is run.'
		}),
		ports: z
			.strictObject({
				count: z.number().int().min(1).max(100).meta({ description: 'How many ports to reserve' }),
				env: z
					.array(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'not a valid variable name'), {
						error: missingOr('name the environment variables that carry the ports')
					})
					.min(1, 'name at least one environment variable')
					.refine((names) => new Set(names).size === names.length, 'a name is used twice')
					.meta({
						description:
							'The environment variables that carry the ports to every session, the check and the setup command: the first name gets the first reserved port, the next name the next port, and so on'
					})
			})
			.refine((p) => p.env.length <= p.count, {
				path: ['env'],
				error: 'more names than reserved ports'
			})
			.optional()
			.meta({
				description:
					'Ports reserved for each run and held for its whole life, so that two runs on one machine never share a port. Left out, no port is held.'
			}),
		pullChecks: z
			.strictObject({
				enabled: z.boolean().optional().meta({
					description:
						'true has Nightjar fix the failed Pull checks of its own draft pull requests before it takes the next Feature; off by default'
				}),
				fixRounds: z
					.number()
					.int()
					.min(1)
					.max(10)
					.optional()
					.meta({
						description: `How many Pull-check fix rounds one pull request may get, counted from its branch's commits; ${String(DEFAULT_PULL_CHECKS.fixRounds)} when left out. After them, the Feature gets the needs-a-person Signal`
					}),
				fixUsd: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most one Pull-check fix round may cost in dollars, its check's fix rounds too; ${String(DEFAULT_PULL_CHECKS.fixUsd)} when left out`
					}),
				fixMinutes: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most minutes one Pull-check fix round may run, its check's fix rounds too; ${String(DEFAULT_PULL_CHECKS.fixMinutes)} when left out`
					})
			})
			.optional()
			.meta({
				description:
					"The pass over Nightjar's own red draft pull requests: it fixes their failed Pull checks until a person engages with the pull request"
			}),
		conflicts: z
			.strictObject({
				enabled: z.boolean().optional().meta({
					description:
						'true has Nightjar, under --watch, merge the base into its own draft pull requests that conflict with it, resolve the conflicts and push one merge commit; off by default'
				}),
				fixRounds: z
					.number()
					.int()
					.min(1)
					.max(10)
					.optional()
					.meta({
						description: `How many Conflict fixes that worked one pull request may get, counted from its branch's commits; one that gives up hands the Feature back at once; ${String(DEFAULT_CONFLICTS.fixRounds)} when left out`
					}),
				fixUsd: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most one Conflict fix may cost in dollars, its check's fix rounds too; ${String(DEFAULT_CONFLICTS.fixUsd)} when left out`
					}),
				fixMinutes: z
					.number()
					.positive()
					.optional()
					.meta({
						description: `The most minutes one Conflict fix may run, its check's fix rounds too; ${String(DEFAULT_CONFLICTS.fixMinutes)} when left out`
					})
			})
			.optional()
			.meta({
				description:
					"The pass over Nightjar's own draft pull requests that conflict with their base: it merges the base in and resolves the conflicts until a person engages with the pull request. In each repo it takes one draft at a time, in the Merge order, and none while an open pull request of Nightjar's merges cleanly. A draft that was handed back for its Review, a Tripwire, a question or red Pull checks comes after those, and its hand-back stays. Never a rebase, and a draft only behind its base is left alone"
			}),
		publish: z
			.union([
				z.boolean(),
				z.strictObject({
					enabled: z.boolean().optional().meta({
						description: 'true switches Publish on, as publish: true does; off by default'
					}),
					noChecksMinutes: z
						.number()
						.positive()
						.optional()
						.meta({
							description: `How long after a draft opened a head commit with no Pull checks counts as green, for a Code host that registers its checks late; ${String(DEFAULT_NO_CHECKS_MINUTES)} when left out`
						})
				})
			])
			.optional()
			.meta({
				description:
					'true (or { "enabled": true }) has Nightjar publish its own draft pull request under --watch once the Feature is complete, its last Review approved, its Pull checks are green and no person has engaged; it never merges one or turns one back into a draft. Off by default, so every pull request stays a draft.'
			})
	})
	.refine(
		(c) =>
			Object.values(c.signals).every(
				(name) => name.trim().toLowerCase() !== c.mark.trim().toLowerCase()
			),
		{ path: ['mark'], error: 'this name is a Signal’s; the mark needs a name of its own' }
	)
	.refine(
		(c) => c.defaultWorkflow === undefined || c.workflows?.[c.defaultWorkflow] !== undefined,
		{
			path: ['defaultWorkflow'],
			error: 'names no Workflow of workflows'
		}
	)
	.refine(
		(c) =>
			c.ports !== undefined || Object.values(c.workflows ?? {}).every((w) => w.serve === undefined),
		{ path: ['workflows'], error: 'a Workflow with serve needs ports, to reserve its port' }
	)
	.refine((c) => c.ports !== undefined || c.explore?.serve === undefined, {
		path: ['explore', 'serve'],
		error: 'serve needs ports, to reserve its port'
	})
	.meta({ title: 'Nightjar factory.json' });

// A repo's `factory.json`, read and resolved with Nightjar's defaults, as `loadConfig` gives it.
export type Config = Omit<z.infer<typeof ConfigSchema>, '$schema' | 'nightjar'> & {
	readonly signals: SignalNames;
};

export type SourceConfig = NonNullable<Config['sources']>[string];

// One `tests` entry: a runner's test files, its command and its support files.
export type TestsConfig = NonNullable<Config['tests']>[number];

// `factory.json`'s schema as JSON Schema, the input it accepts: what `schema/factory.schema.json` holds.
export function configJsonSchema(): object {
	return z.toJSONSchema(ConfigSchema, { io: 'input' });
}

// schema/factory.schema.json as npm run schema writes it, compared as text so the committed file never drifts in key order.
export function configJsonSchemaText(): string {
	return `${JSON.stringify(configJsonSchema(), null, '\t')}\n`;
}

// Refuses a review.standards the checkout lacks, at start, as a rules file that cannot be read is: else every Review's Standards axis fails on it, and no build is approved.
// The Review reads the file from the base branch; this reads the checkout, which a run keeps on the base branch.
export function checkReviewStandards(root: string, config: Config): void {
	const standards = config.review?.standards;
	if (standards === undefined) return;
	try {
		readFileSync(join(root, standards), 'utf8');
	} catch {
		throw new ConfigError(`${CONFIG_FILE}: review.standards: cannot read ${standards} in ${root}`);
	}
}

// The repo's CLAUDE.md and AGENTS.md, then the rules file factory.json names, each under its file name; null when there is none.
// A restricted session loads no CLAUDE.md of its own, so the prompt carries the text.
export function loadRules(root: string, config: Config): string | null {
	const parts: string[] = [];
	for (const name of ['CLAUDE.md', 'AGENTS.md']) {
		const text = readIfThere(join(root, name));
		if (text) parts.push(`## ${name}\n\n${text}`);
	}
	if (config.rules !== undefined) {
		try {
			parts.push(`## ${config.rules}\n\n${readFileSync(join(root, config.rules), 'utf8').trim()}`);
		} catch {
			throw new ConfigError(`${CONFIG_FILE}: rules: cannot read ${config.rules} in ${root}`);
		}
	}
	return parts.length === 0 ? null : parts.join('\n\n');
}

const readIfThere = (path: string): string | null => {
	try {
		return readFileSync(path, 'utf8').trim();
	} catch {
		return null;
	}
};

export const where = (path: readonly PropertyKey[]) =>
	path.length === 0 ? '' : `${path.map(String).join('.')}: `;

// The value at `path` in the parsed file, as the schema met it
const valueAt = (value: unknown, path: readonly PropertyKey[]): unknown =>
	path.reduce<unknown>(
		(at, key) => (typeof at === 'object' && at !== null ? Reflect.get(at, key) : undefined),
		value
	);

// One fault of factory.json in words a person can act on: a number out of range names the value it has and the one to set,
// so "review.fixRounds: 10 is too big; it can be at most 5, so set it to 5 or less"; any other fault is said as the schema says it.
export function faultText(issue: z.core.$ZodIssue, value: unknown): string {
	const key = issue.path.map(String).join('.');
	const had = valueAt(value, issue.path);
	// a message the schema writes itself is kept: only zod's own "Too big" and "Too small" are reworded
	if (key !== '' && typeof had === 'number' && /^Too (big|small)\b/.test(issue.message)) {
		if (issue.code === 'too_big' && issue.origin === 'number') {
			const most = Number(issue.maximum);
			return issue.inclusive === false
				? `${key}: ${String(had)} is too big; it must be below ${String(most)}, so set it lower`
				: `${key}: ${String(had)} is too big; it can be at most ${String(most)}, so set it to ${String(most)} or less`;
		}
		if (issue.code === 'too_small' && issue.origin === 'number') {
			const least = Number(issue.minimum);
			return issue.inclusive === false
				? `${key}: ${String(had)} is too small; it must be above ${String(least)}, so set it higher`
				: `${key}: ${String(had)} is too small; it must be at least ${String(least)}, so set it to ${String(least)} or more`;
		}
	}
	return `${where(issue.path)}${issue.message}`;
}

// The line after the list when every fault is a key this Nightjar does not know: the key may only be newer than it.
// With any other fault in the mix there is none, as a wrong value may be the real fault.
function newerKeysLine(issues: readonly z.core.$ZodIssue[], version: string): string | null {
	const keys: string[] = [];
	for (const issue of issues) {
		if (issue.code !== 'unrecognized_keys') return null;
		for (const key of issue.keys) if (!keys.includes(key)) keys.push(key);
	}
	if (keys.length === 0) return null;
	const named = keys.map((key) => `"${key}"`).join(', ');
	return `${CONFIG_FILE}: ${named} may need a newer Nightjar than ${version}; upgrade it, or remove the ${keys.length === 1 ? 'key' : 'keys'}`;
}

// The one line that stops a Nightjar older than the version factory.json's `nightjar` key names, read before the strict parse so
// that a file with keys this Nightjar does not know gets this line and not a list of them.
// A `nightjar` that is no plain X.Y.Z is left to the schema, which names the key.
function tooOldLine(value: unknown, version: string): string | null {
	if (typeof value !== 'object' || value === null) return null;
	const needed = 'nightjar' in value ? value.nightjar : undefined;
	if (typeof needed !== 'string' || !RELEASE_VERSION.test(needed)) return null;
	if (!isOlder(version, needed)) return null;
	return `${CONFIG_FILE} needs Nightjar ${needed} or newer, and this is ${version}: upgrade it (npm i -g @nonameolsson/nightjar@latest, or npm ci where it is a dev dependency)`;
}

// The repo's factory.json, or a ConfigError naming each field that is wrong.
// `version` is the running Nightjar's; the specs hand one in.
export function loadConfig(root: string, version: string = packageVersion()): Config {
	let text: string;
	try {
		text = readFileSync(join(root, CONFIG_FILE), 'utf8');
	} catch {
		throw new ConfigError(`no ${CONFIG_FILE} in ${root}; run \`nightjar init\` to write one`);
	}
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch (fault) {
		throw new ConfigError(`${CONFIG_FILE} is not JSON: ${why(fault)}`);
	}
	const tooOld = tooOldLine(value, version);
	if (tooOld !== null) throw new ConfigError(tooOld);
	const parsed = ConfigSchema.safeParse(value);
	if (!parsed.success) {
		const lines = parsed.error.issues.map((i) => `${CONFIG_FILE}: ${faultText(i, value)}`);
		const newer = newerKeysLine(parsed.error.issues, version);
		throw new ConfigError((newer === null ? lines : [...lines, newer]).join('\n'));
	}
	const { $schema: _schema, nightjar: _nightjar, ...config } = parsed.data;
	return config;
}
