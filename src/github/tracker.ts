// GitHub Issues as a Tracker: a Feature is an issue with sub-issues; blocking links are issue dependencies.
import { z } from 'zod';
import { firstLine } from '../git.js';
import {
	DEFAULT_MARK,
	featureSignals,
	signalsFrom,
	type Signal,
	type SignalNames
} from '../signals.js';
import { loneTicket } from '../ticket-making.js';
import type {
	Account,
	Comment,
	Feature,
	FeatureWriter,
	ItemId,
	ItemText,
	MirroredStanding,
	ReferencedItem,
	Shelf,
	Standing,
	Ticket,
	TicketCount,
	TicketReference,
	Tracker
} from '../tracker.js';
import {
	oldestFirst,
	sourcedFrom,
	statusNoteOf,
	waitingFrom,
	type SourcedFeature,
	type WaitingExploration,
	type WaitingFeature
} from '../tracker.js';
import { markerSearch } from '../template.js';
import {
	GitHubApi,
	GitHubFailure,
	IssueSchema,
	PAGE,
	type GhRunner,
	type RawIssue
} from './api.js';
import { referencesIn } from './references.js';
import { GitHubTrust } from './trust.js';

const CommentSchema = z.looseObject({
	body: z.string().nullable(),
	user: z.looseObject({ login: z.string() }).nullable(),
	created_at: z.string(),
	author_association: z.string().optional()
});

const CreatedIssueSchema = IssueSchema.extend({ created_at: z.string() });

const SearchSchema = z.looseObject({
	items: z.array(CreatedIssueSchema)
});

const UpdatedIssueSchema = IssueSchema.extend({ updated_at: z.string() });

// GitHub's search pages hold 100 at most and reach no further than 1,000 results.
const SEARCH_PAGES = 10;

// How many references are tried for each one asked for, so unreadable ones cost a bounded number of calls.
const REFERENCE_TRIES = 4;

// One of the repo's issue statuses, as `planning-statuses` lists it and an issue's `status` carries it.
const IssueStatusSchema = z.looseObject({
	id: z.union([z.int(), z.string()]),
	name: z.string(),
	category: z.string().optional()
});

type IssueStatus = z.infer<typeof IssueStatusSchema>;

// The issue statuses Nightjar writes, by Standing. These three are the only names it ever sends: Done, Not planned and Duplicate close the issue on GitHub, and closing stays with the merge and `closeFeature`.
const STATUS_OF: Readonly<Record<MirroredStanding, string>> = {
	queue: 'Todo',
	building: 'In progress',
	waiting: 'In progress',
	pull: 'In review'
};

const MIRRORED_STATUSES = ['Todo', 'In progress', 'In review'] as const;

// A write answers the issue with its status, which a repo without issue statuses leaves out.
const StatusWrittenSchema = IssueSchema.extend({ status: IssueStatusSchema.nullish() });

// The issue number an id names; GitHub has no other kind of id.
function issue(id: ItemId): string {
	if (!/^\d+$/.test(id)) throw new GitHubFailure(`${id} is no GitHub issue number.`);
	return id;
}

// A lone issue has no sub-issues, open or closed, and no parent; with no summary GitHub cannot tell, so it is none.
const isLone = (raw: RawIssue): boolean =>
	raw.sub_issues_summary?.total === 0 && !raw.parent_issue_url;

const toFeature = (raw: RawIssue): Feature => ({
	id: String(raw.number),
	title: raw.title,
	body: raw.body ?? '',
	...(isLone(raw) ? { lone: true as const } : {})
});

// the number an issue URL ends in
const parentOf = (url: string): ItemId => url.slice(url.lastIndexOf('/') + 1);

// null where GitHub gave no summary, or one without the closed count; a lone issue is one Ticket
function countOf(raw: RawIssue): TicketCount | null {
	const summary = raw.sub_issues_summary;
	if (summary?.completed === undefined) return null;
	if (isLone(raw)) return { total: 1, closed: 0 };
	return { total: summary.total, closed: summary.completed };
}

export class GitHubTracker implements Tracker, FeatureWriter {
	private readonly api: GitHubApi;
	readonly loneIssues = true;
	private readonly counts = new Map<ItemId, TicketCount>();
	private readonly trust: GitHubTrust;
	// the signed-in login, read once, for the Status note
	private login: Promise<string> | null = null;
	// the repo's Todo, In progress and In review, read once, for the issue status mirror
	private statuses: Promise<ReadonlyMap<string, IssueStatus>> | null = null;

	constructor(
		readonly repo: string,
		gh: GhRunner,
		private readonly names: SignalNames,
		// factory.json's trusted list; when set it replaces the write-access default
		trusted?: readonly string[],
		// the Nightjar mark's name, factory.json's `mark`
		private readonly mark: string = DEFAULT_MARK,
		// the login Nightjar acts as when it is not the one gh is signed in as: a Nightjar App's bot, whose installation token cannot read `user` (app-token.ts)
		private readonly actingLogin?: () => Promise<string>,
		// the person a Nightjar App acts for, config.json's assignee (Tracker.owner); left out without an App
		readonly owner?: string
	) {
		this.api = new GitHubApi(repo, gh);
		this.trust = new GitHubTrust(this.api, trusted, actingLogin);
	}

	private signalsOf(raw: RawIssue): Signal[] {
		return signalsFrom(
			raw.labels.map((l) => l.name),
			this.names
		);
	}

	async me(): Promise<string> {
		if (this.actingLogin !== undefined) return this.actingLogin();
		const user = await this.api.parse(
			'read the signed-in user',
			['user'],
			z.looseObject({ login: z.string() })
		);
		return user.login;
	}

	// The signed-in login and GitHub's numeric id for the user, as a string.
	async account(): Promise<Account> {
		const schema = z.looseObject({ login: z.string(), id: z.int() });
		const acting = await this.actingLogin?.();
		const user =
			acting === undefined
				? await this.api.parse('read the signed-in user', ['user'], schema)
				: await this.api.parse(
						`read the user ${acting}`,
						[`users/${encodeURIComponent(acting)}`],
						schema
					);
		return { name: user.login, id: String(user.id) };
	}

	async assignedFeatures(person: string): Promise<Feature[]> {
		return this.featuresWith(person, this.names.go);
	}

	// labels in one query must all be there, so each Signal is asked for alone
	waitingOn(person: string): Promise<WaitingFeature[]> {
		return waitingFrom((signal) => this.featuresWith(person, this.names[signal]));
	}

	// The open issues assigned to `person` that carry the explore Signal and not the working Signal, oldest first. A pull request that carries the label is no issue to explore.
	async explorations(person: string): Promise<WaitingExploration[]> {
		const query = new URLSearchParams({
			state: 'open',
			labels: this.names.explore,
			assignee: person,
			sort: 'created',
			direction: 'asc',
			per_page: '100'
		});
		const raw = await this.api.parse(
			'list the issues to explore',
			[`repos/${this.repo}/issues?${query.toString()}`],
			z.array(CreatedIssueSchema)
		);
		return oldestFirst(
			raw
				.filter((i) => {
					const signals = this.signalsOf(i);
					return (
						i.pull_request === undefined &&
						signals.includes('explore') &&
						!signals.includes('working')
					);
				})
				.map((i) => ({ id: String(i.number), title: i.title, createdAt: i.created_at }))
		);
	}

	// the issues whose body holds the Source's marker, open or closed, oldest first
	async featuresFrom(source: string): Promise<SourcedFeature[]> {
		const q = `repo:${this.repo} is:issue in:body "${markerSearch(source)}"`;
		// a search reaches 1,000 results: newest first keeps today's, and the open ones are asked for alone so an old one is not lost
		const found = new Map<number, z.infer<typeof SearchSchema>['items'][number]>();
		for (const query of [q, `${q} is:open`]) {
			for (const item of await this.searchNewestFirst(source, query)) found.set(item.number, item);
		}
		return sourcedFrom(
			source,
			[...found.values()]
				.filter((i) => i.pull_request === undefined)
				.map((i) => ({
					id: String(i.number),
					body: i.body ?? '',
					open: i.state === 'open',
					at: i.created_at
				}))
		);
	}

	private async searchNewestFirst(
		source: string,
		q: string
	): Promise<z.infer<typeof SearchSchema>['items']> {
		const found: z.infer<typeof SearchSchema>['items'] = [];
		for (let page = 1; page <= SEARCH_PAGES; page += 1) {
			const query = new URLSearchParams({
				q,
				sort: 'created',
				order: 'desc',
				per_page: '100',
				page: String(page)
			});
			const got = await this.api.parse(
				`search the issues of Source ${source}`,
				[`search/issues?${query.toString()}`],
				SearchSchema
			);
			found.push(...got.items);
			if (got.items.length < 100) break;
		}
		return found;
	}

	// the open Features assigned to `person` that carry the label, oldest first
	private async featuresWith(person: string, label: string): Promise<Feature[]> {
		const query = new URLSearchParams({
			state: 'open',
			labels: label,
			assignee: person,
			sort: 'created',
			direction: 'asc',
			per_page: '100'
		});
		const raw = await this.api.parse(
			'list the assigned issues',
			[`repos/${this.repo}/issues?${query.toString()}`],
			z.array(IssueSchema)
		);
		for (const i of raw) this.remember(i);
		return raw
			.filter(
				(i) => i.pull_request === undefined && ((i.sub_issues_summary?.total ?? 0) > 0 || isLone(i))
			)
			.map(toFeature);
	}

	// Every page of the person's open issues, newest update first, so the total counts them all; a Signal is a label the list cannot leave out, so it is read here.
	async shelf(person: string, max: number): Promise<Shelf> {
		const query = new URLSearchParams({
			state: 'open',
			assignee: person,
			sort: 'updated',
			direction: 'desc'
		});
		const raw = await this.api.everyPage(
			`list the issues assigned to ${person}`,
			`repos/${this.repo}/issues?${query.toString()}`,
			z.array(UpdatedIssueSchema),
			(page) => page
		);
		const shelved = raw.filter(
			(i) =>
				i.pull_request === undefined &&
				!i.parent_issue_url &&
				featureSignals(this.signalsOf(i)).length === 0
		);
		for (const i of shelved) this.remember(i);
		return {
			features: shelved.slice(0, max).map((i) => ({
				...toFeature(i),
				hasTickets: (i.sub_issues_summary?.total ?? 0) > 0,
				updated: i.updated_at
			})),
			total: shelved.length
		};
	}

	// the sub-issue summary of every issue the lists gave, so counting a listed Feature costs no call
	private remember(raw: RawIssue): void {
		const count = countOf(raw);
		const id = String(raw.number);
		if (count === null) this.counts.delete(id);
		else this.counts.set(id, count);
	}

	// A Feature the lists have not given is read on its own; one that cannot be read has no count.
	async ticketCounts(ids: readonly ItemId[]): Promise<Map<ItemId, TicketCount | null>> {
		const found = new Map<ItemId, TicketCount | null>();
		for (const id of ids) {
			let count = this.counts.get(id) ?? null;
			if (count === null) {
				try {
					const n = issue(id);
					const raw = await this.api.parse(
						`read issue #${n}`,
						[`repos/${this.repo}/issues/${n}`],
						IssueSchema
					);
					count = countOf(raw);
				} catch {
					count = null;
				}
			}
			found.set(id, count);
		}
		return found;
	}

	async feature(id: ItemId): Promise<Feature> {
		const n = issue(id);
		return toFeature(
			await this.api.parse(`read issue #${n}`, [`repos/${this.repo}/issues/${n}`], IssueSchema)
		);
	}

	async standing(id: ItemId): Promise<Standing> {
		const n = issue(id);
		const raw = await this.api.parse(
			`read issue #${n}`,
			[`repos/${this.repo}/issues/${n}`],
			IssueSchema
		);
		const parent =
			raw.sub_issues_summary?.total === 0 && raw.parent_issue_url
				? parentOf(raw.parent_issue_url)
				: undefined;
		return {
			assignees: (raw.assignees ?? []).map((a) => a.login),
			signals: this.signalsOf(raw),
			...(parent === undefined ? {} : { parent }),
			...(raw.state === 'closed' ? { closed: true as const } : {})
		};
	}

	// The issue itself when it has sub-issues, else its sub-issue parent; none for an issue with neither, such as a lone issue.
	async featureOf(id: ItemId): Promise<Feature | null> {
		const n = issue(id);
		const raw = await this.api.parse(
			`read issue #${n}`,
			[`repos/${this.repo}/issues/${n}`],
			IssueSchema
		);
		if ((raw.sub_issues_summary?.total ?? 0) > 0) return toFeature(raw);
		return raw.parent_issue_url ? this.feature(parentOf(raw.parent_issue_url)) : null;
	}

	async tickets(featureId: ItemId): Promise<Ticket[]> {
		const n = issue(featureId);
		const self = await this.api.parse(
			`read issue #${n}`,
			[`repos/${this.repo}/issues/${n}`],
			IssueSchema
		);
		// a lone issue is its own Ticket, ready by being given the Go
		if (isLone(self)) {
			return [
				loneTicket(
					{ id: n, title: self.title, body: self.body ?? '' },
					this.signalsOf(self),
					await this.blockedBy(n),
					self.state === 'open'
				)
			];
		}
		const children = await this.api.parse(
			`list the sub-issues of #${n}`,
			[`repos/${this.repo}/issues/${n}/sub_issues?${PAGE}`],
			z.array(IssueSchema)
		);
		const tickets: Ticket[] = [];
		for (const child of children) {
			tickets.push({
				id: String(child.number),
				title: child.title,
				body: child.body ?? '',
				open: child.state === 'open',
				signals: this.signalsOf(child),
				blockedBy: await this.blockedBy(String(child.number))
			});
		}
		return tickets;
	}

	private async blockedBy(id: ItemId) {
		const n = issue(id);
		const raw = await this.api.parse(
			`list what blocks #${n}`,
			[`repos/${this.repo}/issues/${n}/dependencies/blocked_by?${PAGE}`],
			z.array(IssueSchema)
		);
		return raw.map((i) => ({ id: String(i.number), open: i.state === 'open' }));
	}

	async comments(id: ItemId): Promise<Comment[]> {
		const n = issue(id);
		const raw = await this.api.parse(
			`list the comments on #${n}`,
			[`repos/${this.repo}/issues/${n}/comments?${PAGE}`],
			z.array(CommentSchema)
		);
		const comments: Comment[] = [];
		for (const c of raw) {
			const author = c.user?.login ?? '';
			comments.push({
				author,
				body: c.body ?? '',
				at: c.created_at,
				trusted: await this.trust.isTrusted(author, c.author_association)
			});
		}
		return comments;
	}

	// The issues (or pull requests) the body and comments refer to as `#12`, `o/r#12` or a link, each read with its comments. Only these are read: what they refer to is not followed. A reference GitHub does not answer for is skipped, and the tries are capped, as anyone may write a thousand references.
	async referenced(id: ItemId, max: number): Promise<ReferencedItem[]> {
		const n = issue(id);
		const subject = await this.feature(n);
		const texts = [subject.body, ...(await this.comments(n)).map((c) => c.body)];
		const candidates = [...new Set(texts.flatMap((text) => referencesIn(text, this.repo)))].filter(
			(r) => r !== n
		);
		const found: ReferencedItem[] = [];
		for (const ref of candidates.slice(0, max * REFERENCE_TRIES)) {
			if (found.length >= max) break;
			try {
				const raw = await this.api.parse(
					`read issue #${ref}`,
					[`repos/${this.repo}/issues/${ref}`],
					IssueSchema
				);
				found.push({
					id: String(raw.number),
					title: raw.title,
					body: raw.body ?? '',
					comments: await this.comments(ref)
				});
			} catch {
				// one that cannot be read is left out, and the next is read in its place
			}
		}
		return found;
	}

	trusts(person: string): Promise<boolean> {
		return this.trust.isTrusted(person);
	}

	// GitHub drops an assignee it cannot assign without a word, so the answer is read for them.
	async assign(id: ItemId, person: string): Promise<void> {
		const n = issue(id);
		const got = await this.api.parse(
			`assign #${n} to ${person}`,
			['-X', 'POST', `repos/${this.repo}/issues/${n}/assignees`, '-f', `assignees[]=${person}`],
			IssueSchema
		);
		const held = (got.assignees ?? []).some((a) => a.login.toLowerCase() === person.toLowerCase());
		if (!held) {
			throw new GitHubFailure(
				`GitHub did not assign #${n} to ${person}, who cannot be assigned issues on ${this.repo}.`
			);
		}
	}

	async addSignal(id: ItemId, signal: Signal): Promise<void> {
		const n = issue(id);
		const label = this.names[signal];
		await this.api.call(`label #${n} ${label}`, [
			'-X',
			'POST',
			`repos/${this.repo}/issues/${n}/labels`,
			'-f',
			`labels[]=${label}`
		]);
	}

	// The Nightjar mark as an issue label; GitHub takes a label the issue already has without a fault, and makes a label the repo lacks.
	async addMark(id: ItemId): Promise<void> {
		const n = issue(id);
		await this.api.call(`label #${n} ${this.mark}`, [
			'-X',
			'POST',
			`repos/${this.repo}/issues/${n}/labels`,
			'-f',
			`labels[]=${this.mark}`
		]);
	}

	// The repo's issue statuses Nightjar writes (Todo, In progress, In review), by name. Read once per Tracker; a read that failed is not kept, so the next asks again. Throws a GitHubFailure naming what the repo lacks.
	issueStatuses(): Promise<ReadonlyMap<string, IssueStatus>> {
		this.statuses ??= this.readStatuses().catch((fault: unknown) => {
			this.statuses = null;
			throw fault;
		});
		return this.statuses;
	}

	private async readStatuses(): Promise<ReadonlyMap<string, IssueStatus>> {
		const listed = await this.api.find(
			'list the issue statuses',
			[`repos/${this.repo}/planning-statuses`],
			z.array(IssueStatusSchema)
		);
		if (listed === null) {
			throw new GitHubFailure(
				`${this.repo} has no issue statuses (GitHub answered 404 to planning-statuses). Turn issue statuses on for the repo (a public preview feature), or take issueStatus out of factory.json.`
			);
		}
		const found = new Map<string, IssueStatus>();
		for (const name of MIRRORED_STATUSES) {
			const status = listed.find((s) => s.name.trim().toLowerCase() === name.toLowerCase());
			if (status !== undefined) found.set(name, status);
		}
		const missing = MIRRORED_STATUSES.filter((name) => !found.has(name));
		if (missing.length > 0) {
			throw new GitHubFailure(
				`The issue statuses of ${this.repo} lack ${missing.join(' and ')} (it has ${listed.map((s) => s.name).join(', ') || 'none'}). Add ${missing.length === 1 ? 'it' : 'them'} to the repo's issue statuses, or take issueStatus out of factory.json.`
			);
		}
		return found;
	}

	// Writes the issue's own status (docs/adr/0043). Only Todo, In progress and In review are ever sent, never Done, Not planned or Duplicate, which would close the issue. A closed issue is left alone: a status of another category would reopen it.
	async mirrorStanding(id: ItemId, standing: MirroredStanding): Promise<void> {
		const n = issue(id);
		// a Tracker module's caller may pass what the type forbids
		if (!Object.hasOwn(STATUS_OF, standing)) {
			throw new GitHubFailure(`${standing} is no Standing to write to #${n}'s status.`);
		}
		const name = STATUS_OF[standing];
		const status = (await this.issueStatuses()).get(name);
		if (status === undefined) throw new GitHubFailure(`${this.repo} has no issue status ${name}.`);
		const path = `repos/${this.repo}/issues/${n}`;
		const now = await this.api.parse(`read issue #${n}`, [path], IssueSchema);
		if (now.state === 'closed') return;
		// GitHub takes the status's name, not its id (docs.github.com/en/rest/issues/issues#update-an-issue)
		const written = await this.api.parse(
			`set the status of #${n} to ${name}`,
			['-X', 'PATCH', path, '-f', `status=${status.name}`],
			StatusWrittenSchema
		);
		// a status GitHub did not take is no write
		const left = written.status?.name;
		if (left !== undefined && left !== status.name) {
			throw new GitHubFailure(`GitHub left #${n} in ${left} after it was asked to set ${name}.`);
		}
	}

	async removeSignal(id: ItemId, signal: Signal): Promise<void> {
		const n = issue(id);
		const label = this.names[signal];
		const got = await this.api.raw([
			'-X',
			'DELETE',
			`repos/${this.repo}/issues/${n}/labels/${encodeURIComponent(label)}`
		]);
		if (!got.ok && !/404|Label does not exist/.test(got.err + got.out)) {
			throw new GitHubFailure(`gh could not take ${label} off #${n}: ${firstLine(got.err)}`);
		}
	}

	// The comment's own address, which GitHub answers with.
	async comment(id: ItemId, body: string): Promise<string | undefined> {
		const n = issue(id);
		const made = await this.api.call(`comment on #${n}`, [
			'-X',
			'POST',
			`repos/${this.repo}/issues/${n}/comments`,
			'-f',
			`body=${body}`
		]);
		const url = z.looseObject({ html_url: z.string() }).safeParse(made);
		return url.success ? url.data.html_url : undefined;
	}

	// Every page of the comments is read, so a note made among more than one page's worth is still found. A note the owner wrote before a Nightjar App acted for them is never edited: the App posts its own, which the caller carried the old note's Earlier runs into (docs/adr/0051).
	async statusNote(id: ItemId, body: string): Promise<void> {
		const n = issue(id);
		const me = await this.signedIn();
		const listed = await this.api.everyPage(
			`list the comments on #${n}`,
			`repos/${this.repo}/issues/${n}/comments`,
			z.array(CommentSchema.extend({ id: z.number() })),
			(page) => page
		);
		const found = statusNoteOf(
			listed.map((c) => ({ id: c.id, author: c.user?.login ?? '', body: c.body ?? '' })),
			me
		);
		if (found === undefined) {
			await this.comment(id, body);
			return;
		}
		await this.api.call(`edit the Status note on #${n}`, [
			'-X',
			'PATCH',
			`repos/${this.repo}/issues/comments/${String(found.id)}`,
			'-f',
			`body=${body}`
		]);
	}

	// Closed as completed, the way a person closes an issue that is done. One already closed is left as it is, so an issue a person ruled out as not planned stays so.
	async closeFeature(id: ItemId): Promise<void> {
		const n = issue(id);
		const path = `repos/${this.repo}/issues/${n}`;
		const raw = await this.api.parse(`read issue #${n}`, [path], IssueSchema);
		if (raw.state === 'closed') return;
		const closed = await this.api.parse(
			`close #${n} as completed`,
			['-X', 'PATCH', path, '-f', 'state=closed', '-f', 'state_reason=completed'],
			IssueSchema
		);
		if (closed.state !== 'closed') {
			throw new GitHubFailure(`GitHub left #${n} still open after it was asked to close it.`);
		}
	}

	// The title and body only; the state, the labels and the assignees stay as they are.
	async rewriteFeature(id: ItemId, { title, body }: ItemText): Promise<void> {
		const n = issue(id);
		await this.api.parse(
			`rewrite #${n}`,
			[
				'-X',
				'PATCH',
				`repos/${this.repo}/issues/${n}`,
				'-f',
				`title=${title}`,
				'-f',
				`body=${body}`
			],
			IssueSchema
		);
	}

	private signedIn(): Promise<string> {
		// a read that failed is not kept, so the next note asks again
		this.login ??= this.me().catch((fault: unknown) => {
			this.login = null;
			throw fault;
		});
		return this.login;
	}

	reference(id: ItemId): TicketReference {
		return { id, text: `#${issue(id)}` };
	}

	async createFeature({ title, body }: ItemText): Promise<ItemId> {
		const made = await this.api.parse(
			`open the issue ${title}`,
			['-X', 'POST', `repos/${this.repo}/issues`, '-f', `title=${title}`, '-f', `body=${body}`],
			IssueSchema
		);
		return String(made.number);
	}

	async createTicket(featureId: ItemId, ticket: ItemText): Promise<ItemId> {
		const id = await this.createFeature(ticket);
		const n = issue(featureId);
		await this.api.call(`make #${id} a sub-issue of #${n}`, [
			'-X',
			'POST',
			`repos/${this.repo}/issues/${n}/sub_issues`,
			'-F',
			`sub_issue_id=${String(await this.databaseId(id))}`
		]);
		return id;
	}

	async block(id: ItemId, blocker: ItemId): Promise<void> {
		const n = issue(id);
		await this.api.call(`mark #${n} blocked by #${issue(blocker)}`, [
			'-X',
			'POST',
			`repos/${this.repo}/issues/${n}/dependencies/blocked_by`,
			'-F',
			`issue_id=${String(await this.databaseId(blocker))}`
		]);
	}

	// GitHub's own id of issue `id`, which the sub-issue and dependency calls take.
	private async databaseId(id: ItemId): Promise<number> {
		const n = issue(id);
		const raw = await this.api.parse(
			`read issue #${n}`,
			[`repos/${this.repo}/issues/${n}`],
			IssueSchema
		);
		if (raw.id === undefined) throw new GitHubFailure(`GitHub gave no id for #${n}.`);
		return raw.id;
	}
}
