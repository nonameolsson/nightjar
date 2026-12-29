// Runs the contract suites with no test runner, so an installed Nightjar can check a repo's own Adapter.
import { assignContract } from './assign.js';
import type { ContractCase } from './case.js';
import { commitChecksContract } from './commit-checks.js';
import { codeHostContract, type CodeHostHarness, type CodeHostSubject } from './code-host.js';
import { evidenceContract } from './evidence.js';
import { feedbackContract } from './feedback.js';
import { mergedPullsContract } from './merged-pulls.js';
import { nightjarDraftsContract } from './nightjar-drafts.js';
import { openPullsContract } from './open-pulls.js';
import { botPullsContract } from './bot-pulls.js';
import { publishContract } from './publish.js';
import { pushProtectionContract } from './push-protection.js';
import { pullStateContract } from './pull-state.js';
import { releaseStateContract } from './release-state.js';
import { reviewThreadsContract } from './review-threads.js';
import { canCreate, canSweep } from '../tracker.js';
import { featureWriterContract } from './feature-writer.js';
import { trackerContract, type TrackerHarness, type TrackerSubject } from './tracker.js';
import { explorationsContract } from './explorations.js';
import { openItemsContract } from './open-items.js';
import { referencedContract } from './referenced.js';
import { shelfContract } from './shelf.js';
import { statusNoteContract } from './status-note.js';
import { closeFeatureContract } from './close-feature.js';
import { closeItemContract } from './close-item.js';
import { sweepMakerContract } from './sweep-maker.js';
import { sourcesContract } from './sources.js';
import { ticketCountsContract } from './ticket-counts.js';
import { waitingOnContract } from './waiting-on.js';
import { why } from '../say.js';

// A module exports the harnesses of the Adapters it wants checked.
export class ContractRefusal extends Error {}

export interface CaseResult {
	readonly name: string;
	readonly ok: boolean;
	// why it failed
	readonly error?: string;
}

export interface SuiteResult {
	readonly title: string;
	readonly results: readonly CaseResult[];
}

export interface Report {
	readonly suites: readonly SuiteResult[];
	readonly total: number;
	readonly failed: number;
}

async function runSuite<Harness>(
	title: string,
	cases: readonly ContractCase<Harness>[],
	harness: Harness
): Promise<SuiteResult> {
	const results: CaseResult[] = [];
	for (const c of cases) {
		try {
			await c.run(harness);
			results.push({ name: c.name, ok: true });
		} catch (fault) {
			results.push({
				name: c.name,
				ok: false,
				error: why(fault)
			});
		}
	}
	return { title, results };
}

function harnessOf(exports: Record<string, unknown>, name: string): unknown {
	const found = exports[name];
	if (found !== undefined && typeof found !== 'function') {
		throw new ContractRefusal(`exports ${name}, which is not a function`);
	}
	return found;
}

// A module's harness is a function a person wrote: nothing short of running it says whether it makes what a harness makes, and saying so is what the suites are for. So its type is taken on trust here, once for each kind, and every suite after takes it as that.
const trackerHarnessOf = (exports: Record<string, unknown>) =>
	// eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- taken on trust, as above
	harnessOf(exports, 'trackerHarness') as TrackerHarness | undefined;
const codeHostHarnessOf = (exports: Record<string, unknown>) =>
	// eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- taken on trust, as above
	harnessOf(exports, 'codeHostHarness') as CodeHostHarness | undefined;

// What the Tracker can do beyond the interface's required methods. A harness that cannot build a Tracker over an empty world has failed every case already, so it is asked nothing more.
async function optionalSuites(harness: TrackerHarness): Promise<{
	creates: boolean;
	waitsOn: boolean;
	finds: boolean;
	assigns: boolean;
	counts: boolean;
	shelves: boolean;
	notes: boolean;
	refers: boolean;
	explores: boolean;
	closes: boolean;
	sweeps: boolean;
	lists: boolean;
	closesItems: boolean;
}> {
	let subject: TrackerSubject;
	try {
		subject = await harness({ person: 'ann', trusted: ['ann'], items: [] });
	} catch {
		return {
			creates: false,
			waitsOn: false,
			finds: false,
			assigns: false,
			counts: false,
			shelves: false,
			notes: false,
			refers: false,
			explores: false,
			closes: false,
			sweeps: false,
			lists: false,
			closesItems: false
		};
	}
	try {
		return {
			creates: canCreate(subject.tracker),
			waitsOn: typeof subject.tracker.waitingOn === 'function',
			finds: typeof subject.tracker.featuresFrom === 'function',
			assigns: typeof subject.tracker.assign === 'function',
			counts: typeof subject.tracker.ticketCounts === 'function',
			shelves: typeof subject.tracker.shelf === 'function',
			notes: typeof subject.tracker.statusNote === 'function',
			refers: typeof subject.tracker.referenced === 'function',
			explores: typeof subject.tracker.explorations === 'function',
			closes: typeof subject.tracker.closeFeature === 'function',
			sweeps: canCreate(subject.tracker) && canSweep(subject.tracker),
			lists: typeof subject.tracker.openItems === 'function',
			closesItems: typeof subject.tracker.closeItem === 'function'
		};
	} finally {
		await subject.close?.();
	}
}

// Whether the Code host has `method`; a harness that cannot build one has failed every case already.
async function hasMethod(
	harness: CodeHostHarness,
	method:
		| 'nightjarDrafts'
		| 'publish'
		| 'botPulls'
		| 'pullState'
		| 'postReview'
		| 'commitChecks'
		| 'pushProtection'
		| 'attachEvidence'
		| 'mergedNightjarPulls'
): Promise<boolean> {
	let subject: CodeHostSubject;
	try {
		subject = await harness();
	} catch {
		return false;
	}
	try {
		return typeof subject.codeHost[method] === 'function';
	} finally {
		await subject.close?.();
	}
}

// Whether the Code host has `releaseState` and the harness gives the `release` world its suite needs; a module written before the suite gives none, and is skipped.
async function hasRelease(harness: CodeHostHarness): Promise<boolean> {
	let subject: CodeHostSubject;
	try {
		subject = await harness();
	} catch {
		return false;
	}
	try {
		return typeof subject.codeHost.releaseState === 'function' && subject.release !== undefined;
	} finally {
		await subject.close?.();
	}
}

// Whether the Code host answers feedback, and whether it lists its open pull requests too. A harness that cannot make a Code host has failed every case already, so it is asked nothing more.
async function hasFeedback(
	harness: CodeHostHarness
): Promise<{ readonly feedback: boolean; readonly openPulls: boolean }> {
	let subject: CodeHostSubject;
	try {
		subject = await harness();
	} catch {
		return { feedback: false, openPulls: false };
	}
	try {
		const { codeHost } = subject;
		return {
			feedback: typeof codeHost.feedback === 'function' && typeof codeHost.reply === 'function',
			openPulls: typeof codeHost.openPulls === 'function'
		};
	} finally {
		await subject.close?.();
	}
}

// The creation suite runs too when the Tracker makes Features, the waitingOn suite when it has waitingOn, the sources suite when it has featuresFrom, the assign suite when it has assign, the ticket counts suite when it has ticketCounts, the shelf suite when it has shelf, the Status note suite when it has statusNote, the referenced suite when it has referenced, the explorations suite when it has explorations, the close Feature suite when it has closeFeature, the Sweeps suite when it makes Features and has sweep, createFeatureUnder and sweeps, the open items suite when it has openItems, the close item suite when it has closeItem,the Nightjar drafts suite when the Code host has nightjarDrafts, the feedback suite when it has feedback and reply, the open pull requests suite when it has openPulls, the publish suite when it has publish, the pull state suite when it has pullState, the Review threads suite when it has postReview, the commit checks suite when it has commitChecks, the push protection suite when it has pushProtection, the evidence suite when it has attachEvidence, and the merged pull requests suite when it has mergedNightjarPulls.
export async function runContract(exports: Record<string, unknown>): Promise<Report> {
	const tracker = trackerHarnessOf(exports);
	const codeHost = codeHostHarnessOf(exports);
	if (tracker === undefined && codeHost === undefined) {
		throw new ContractRefusal('exports neither trackerHarness nor codeHostHarness');
	}
	const suites: SuiteResult[] = [];
	if (tracker !== undefined) {
		suites.push(await runSuite('Tracker', trackerContract, tracker));
		const has = await optionalSuites(tracker);
		if (has.creates) {
			suites.push(await runSuite('Tracker creation', featureWriterContract, tracker));
		}
		if (has.waitsOn) {
			suites.push(await runSuite('Tracker waiting on', waitingOnContract, tracker));
		}
		if (has.finds) {
			suites.push(await runSuite('Tracker sources', sourcesContract, tracker));
		}
		if (has.assigns) {
			suites.push(await runSuite('Tracker assign', assignContract, tracker));
		}
		if (has.counts) {
			suites.push(await runSuite('Tracker ticket counts', ticketCountsContract, tracker));
		}
		if (has.shelves) {
			suites.push(await runSuite('Tracker shelf', shelfContract, tracker));
		}
		if (has.notes) {
			suites.push(await runSuite('Tracker Status note', statusNoteContract, tracker));
		}
		if (has.refers) {
			suites.push(await runSuite('Tracker referenced', referencedContract, tracker));
		}
		if (has.explores) {
			suites.push(await runSuite('Tracker explorations', explorationsContract, tracker));
		}
		if (has.closes) {
			suites.push(await runSuite('Tracker close Feature', closeFeatureContract, tracker));
		}
		if (has.sweeps) {
			suites.push(await runSuite('Tracker Sweeps', sweepMakerContract, tracker));
		}
		if (has.lists) {
			suites.push(await runSuite('Tracker open items', openItemsContract, tracker));
		}
		if (has.closesItems) {
			suites.push(await runSuite('Tracker close item', closeItemContract, tracker));
		}
	}
	if (codeHost !== undefined) {
		suites.push(await runSuite('Code host', codeHostContract, codeHost));
		if (await hasMethod(codeHost, 'nightjarDrafts')) {
			suites.push(await runSuite('Code host Nightjar drafts', nightjarDraftsContract, codeHost));
		}
		const has = await hasFeedback(codeHost);
		if (has.feedback) {
			suites.push(await runSuite('Code host feedback', feedbackContract, codeHost));
		}
		if (has.openPulls) {
			suites.push(await runSuite('Code host open pull requests', openPullsContract, codeHost));
		}
		if (await hasMethod(codeHost, 'publish')) {
			suites.push(await runSuite('Code host publish', publishContract, codeHost));
		}
		if (await hasMethod(codeHost, 'botPulls')) {
			suites.push(await runSuite('Code host bot pull requests', botPullsContract, codeHost));
		}
		if (await hasMethod(codeHost, 'pullState')) {
			suites.push(await runSuite('Code host pull state', pullStateContract, codeHost));
		}
		if (await hasMethod(codeHost, 'postReview')) {
			suites.push(await runSuite('Code host Review threads', reviewThreadsContract, codeHost));
		}
		if (await hasMethod(codeHost, 'commitChecks')) {
			suites.push(await runSuite('Code host commit checks', commitChecksContract, codeHost));
		}
		if (await hasRelease(codeHost)) {
			suites.push(await runSuite('Code host release state', releaseStateContract, codeHost));
		}
		if (await hasMethod(codeHost, 'pushProtection')) {
			suites.push(await runSuite('Code host push protection', pushProtectionContract, codeHost));
		}
		if (await hasMethod(codeHost, 'attachEvidence')) {
			suites.push(await runSuite('Code host evidence', evidenceContract, codeHost));
		}
		if (await hasMethod(codeHost, 'mergedNightjarPulls')) {
			suites.push(await runSuite('Code host merged pull requests', mergedPullsContract, codeHost));
		}
	}
	const all = suites.flatMap((s) => s.results);
	return { suites, total: all.length, failed: all.filter((r) => !r.ok).length };
}

const indent = (text: string, by: string) =>
	text
		.split('\n')
		.map((line) => `${by}${line}`.trimEnd())
		.join('\n');

export function formatReport(report: Report): string {
	const lines: string[] = [];
	for (const suite of report.suites) {
		lines.push(`${suite.title} contract`);
		for (const r of suite.results) {
			lines.push(`  ${r.ok ? 'ok  ' : 'FAIL'}  ${r.name}`);
			if (r.error !== undefined) lines.push(indent(r.error.trim(), '        '));
		}
		lines.push('');
	}
	lines.push(
		report.failed === 0
			? `All ${String(report.total)} behaviours pass.`
			: `${String(report.failed)} of ${String(report.total)} behaviours fail.`
	);
	return lines.join('\n');
}
