// GitHub Issues as a Tracker: a Feature is an issue with sub-issues; blocking links are issue dependencies. With `tracker.reach` "owner" (docs/adr/0026) it reads the issues of every repo of its repo's owner: one of its own repo is named by its number, one of another repo as `owner/name#N`.
import { z } from 'zod';
import { firstLine } from '../git.js';
import {
	DEFAULT_MARK,
	featureSignals,
	signalsFrom,
	type Signal,
	type SignalNames
} from '../signals.js';
import { inProject, isTicketUnder, repoOf, reposOf } from '../repo-line.js';
import { why } from '../say.js';
import { loneTicket } from '../ticket-making.js';
import type {
	Account,
	Blocker,
	ClosedAs,
	Comment,
	Feature,
	FeatureWriter,
	GoCarrier,
	ItemId,
	ItemState,
	ItemText,
	ManyAsk,
	ManyRead,
	MirroredStanding,
	OpenItem,
	ReferencedItem,
	Shelf,
	Standing,
	Sweep,
	SweepMaker,
	Ticket,
	TicketCount,
	TicketOutline,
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
	repoOfApiUrl,
	type GhRunner,
	type RawIssue
} from './api.js';
import {
	BLOCKER_FIELDS,
	BlockersSchema,
	COMMENT_FIELDS,
	ISSUE_FIELDS,
	IssueNodeSchema,
	keyOf,
	readIssues,
	restLogin,
	TALK_FIELDS,
	TalkSchema,
	STATE_FIELDS,
	TICKET_FIELDS,
	type CommentNode,
	type IssueAt,
	type IssueNode
} from './many.js';
import { installedRepos } from './owner-labels.js';
import { referencesIn } from './references.js';
import { GitHubTrust } from './trust.js';

const CommentSchema = z.looseObject({
	body: z.string().nullable(),
	user: z.looseObject({ login: z.string() }).nullable(),
	created_at: z.string(),
	author_association: z.string().optional()
});

// One event of an issue's history: for a `labeled` one, who put which label on. The actor is null once their account is gone.
const EventSchema = z.looseObject({
	event: z.string(),
	actor: z.looseObject({ login: z.string() }).nullish(),
	label: z.looseObject({ name: z.string() }).nullish()
});

const CreatedIssueSchema = IssueSchema.extend({ created_at: z.string() });

const SearchSchema = z.looseObject({
	items: z.array(CreatedIssueSchema)
});

const UpdatedIssueSchema = IssueSchema.extend({ updated_at: z.string() });

// An issue as `openItems` lists it.
const OpenIssueSchema = IssueSchema.extend({
	created_at: z.string(),
	updated_at: z.string(),
	milestone: z.looseObject({ title: z.string() }).nullish(),
	author_association: z.string().optional()
});

// A comment as GitHub gave it, by REST or GraphQL, before its author's trust is read.
interface SaidComment {
	readonly author: string;
	readonly body: string;
	readonly at: string;
	readonly association?: string;
}

const restComment = (c: z.infer<typeof CommentSchema>): SaidComment => ({
	author: c.user?.login ?? '',
	body: c.body ?? '',
	at: c.created_at,
	...(c.author_association === undefined ? {} : { association: c.author_association })
});

const nodeComment = (c: CommentNode): SaidComment => ({
	author: restLogin(c.author),
	body: c.body,
	at: c.createdAt,
	association: c.authorAssociation
});

const AccountSchema = z.looseObject({ type: z.string() });

type Found = z.infer<typeof SearchSchema>['items'];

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

// The issue statuses Nightjar writes, by Standing. These three are the only names it ever sends: Done, Not planned and Duplicate close the issue on GitHub, and closing stays with the merge, `closeFeature` and `closeItem`.
const STATUS_OF: Readonly<Record<MirroredStanding, string>> = {
	queue: 'Todo',
	building: 'In progress',
	waiting: 'In progress',
	pull: 'In review'
};

const MIRRORED_STATUSES = ['Todo', 'In progress', 'In review'] as const;

// A write answers the issue with its status, which a repo without issue statuses leaves out.
const StatusWrittenSchema = IssueSchema.extend({ status: IssueStatusSchema.nullish() });

// GitHub keeps names without regard to case.
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// How a list of issues across repos is ordered, and the label it is narrowed to.
type IssueOrder = {
	readonly labels?: string;
	readonly sort: 'created' | 'updated';
	readonly direction: 'asc' | 'desc';
};

const ownerOf = (repo: string): string => repo.split('/')[0] ?? repo;

// An issue as the Tracker reaches it: its repo and number, how a person names it (`#N` in the Tracker's own repo, `owner/name#N` in another), and its API path.
interface Place {
	readonly repo: string;
	readonly n: string;
	readonly ref: string;
	readonly path: string;
}

// `owner/name#N`, an issue of another repo of the owner
const QUALIFIED = /^([^/\s#]+\/[^/\s#]+)#(\d+)$/;

// A lone issue has no sub-issues, open or closed, and no parent; with no summary GitHub cannot tell, so it is none.
const isLone = (raw: RawIssue): boolean =>
	raw.sub_issues_summary?.total === 0 && !raw.parent_issue_url;

// the number an issue URL ends in
const numberOf = (url: string): number => Number(url.slice(url.lastIndexOf('/') + 1));

// null where GitHub gave no summary, or one without the closed count; a lone issue is one Ticket
function countOf(raw: RawIssue): TicketCount | null {
	const summary = raw.sub_issues_summary;
	if (summary?.completed === undefined) return null;
	if (isLone(raw)) return { total: 1, closed: 0 };
	return { total: summary.total, closed: summary.completed };
}

// The built-in Tracker for GitHub Issues, through the `gh` command: a Feature is an issue, its Tickets are its sub-issues, and Signals are labels.
export class GitHubTracker implements Tracker, FeatureWriter, SweepMaker {
	private readonly api: GitHubApi;
	readonly loneIssues = true;
	private readonly counts = new Map<ItemId, TicketCount>();
	// the rule for whose words count, by the repo whose write access it reads
	private readonly trustByRepo = new Map<string, GitHubTrust>();
	// the signed-in login, read once
	private login: Promise<string> | null = null;
	// each repo's Todo, In progress and In review, read once, for the issue status mirror
	private readonly statuses = new Map<string, Promise<ReadonlyMap<string, IssueStatus>>>();
	// the owner whose repos it reads, with `reach` "owner"; null when it reads its own repo alone
	private readonly reachOwner: string | null;

	constructor(
		readonly repo: string,
		private readonly gh: GhRunner,
		private readonly names: SignalNames,
		// factory.json's trusted list; when set it replaces the write-access default
		private readonly trusted?: readonly string[],
		// the Nightjar mark's name, factory.json's `mark`
		private readonly mark: string = DEFAULT_MARK,
		// the login Nightjar acts as when it is not the one gh is signed in as: a Nightjar App's bot, whose installation token cannot read `user` (app-token.ts)
		private readonly actingLogin?: () => Promise<string>,
		// the person a Nightjar App acts for, config.json's assignee (Tracker.owner); left out without an App
		readonly owner?: string,
		// factory.json's tracker.reach: "owner" reads the issues of every repo of the repo's owner (docs/adr/0026)
		reach: 'repo' | 'owner' = 'repo'
	) {
		this.api = new GitHubApi(repo, gh);
		this.reachOwner = reach === 'owner' ? ownerOf(repo) : null;
	}

	// The issue an id names: a number is one of the Tracker's own repo; with reach "owner", `owner/name#N` is one of another repo of the owner.
	private at(id: ItemId): Place {
		if (/^\d+$/.test(id)) return this.place(this.repo, id);
		const full = QUALIFIED.exec(id);
		if (full !== null && this.reachOwner !== null) {
			const [, repo = '', n = ''] = full;
			if (same(repo, this.repo)) return this.place(this.repo, n);
			if (same(ownerOf(repo), this.reachOwner)) return this.place(repo, n);
			throw new GitHubFailure(
				`${id} is an issue of ${ownerOf(repo)}, and this run reads the repos of ${this.reachOwner} alone.`
			);
		}
		throw new GitHubFailure(`${id} is no GitHub issue number.`);
	}

	private place(repo: string, n: string): Place {
		return {
			repo,
			n,
			ref: same(repo, this.repo) ? `#${n}` : `${repo}#${n}`,
			path: `repos/${repo}/issues/${n}`
		};
	}

	// The id of issue `number` of `repo`, as `at` reads it back: its number alone in the Tracker's own repo, and in any repo when it reads that one alone.
	private idOf(repo: string, number: number): ItemId {
		return this.reachOwner === null || same(repo, this.repo)
			? String(number)
			: `${repo}#${String(number)}`;
	}

	// The id of an issue GitHub gave, in the repo its address names, else in `asked`, the repo the call was made of.
	private idOfRaw(raw: RawIssue, asked: string): ItemId {
		return this.idOf(this.repoOfRaw(raw, asked), raw.number);
	}

	private repoOfRaw(raw: RawIssue, asked: string): string {
		return (raw.repository_url === undefined ? null : repoOfApiUrl(raw.repository_url)) ?? asked;
	}

	// The repo the item lives in, `owner/name`.
	livesIn(id: ItemId): string {
		return this.at(id).repo;
	}

	private toFeature(raw: RawIssue, asked: string): Feature {
		return {
			id: this.idOfRaw(raw, asked),
			title: raw.title,
			body: raw.body ?? '',
			...(isLone(raw) ? { lone: true as const } : {})
		};
	}

	// Write access on `repo` decides, unless factory.json's trusted list does.
	private trustOf(repo: string): GitHubTrust {
		const key = repo.toLowerCase();
		let trust = this.trustByRepo.get(key);
		if (trust === undefined) {
			trust = new GitHubTrust(new GitHubApi(repo, this.gh), this.trusted, this.actingLogin);
			this.trustByRepo.set(key, trust);
		}
		return trust;
	}

	private signalsOf(raw: RawIssue): Signal[] {
		return signalsFrom(
			raw.labels.map((l) => l.name),
			this.names
		);
	}

	// read once, as the login does not change while Nightjar runs; a read that failed is not kept, so the next call asks again
	me(): Promise<string> {
		this.login ??= this.readMe().catch((fault: unknown) => {
			this.login = null;
			throw fault;
		});
		return this.login;
	}

	private async readMe(): Promise<string> {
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

	// The open issues assigned to `person` that carry the explore Signal and not the working Signal, oldest first. A pull request that carries the label is no issue to explore. An Exploration runs in the Tracker's own repo, so only its issues are listed.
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

	// The open issues that carry the Go, whoever they are assigned to, oldest first, of the Tracker's own repo, or with `reach` "owner" of every repo of the owner: a Feature (it has sub-issues), a Ticket (it has a parent, named as its Feature only when it is in a repo the Tracker reaches) or a lone issue. A pull request is none, and an issue GitHub gave no sub-issue summary for cannot be placed, so it is left out.
	async carryingGo(): Promise<GoCarrier[]> {
		const params = { labels: this.names.go, sort: 'created', direction: 'asc' } as const;
		const what = 'list the issues that carry the Go';
		const raw =
			this.reachOwner === null
				? await this.api.parse(
						what,
						[
							`repos/${this.repo}/issues?${new URLSearchParams({ state: 'open', ...params, per_page: '100' }).toString()}`
						],
						z.array(IssueSchema)
					)
				: await this.ofOwner(
						`${what} across ${this.reachOwner}`,
						null,
						params,
						z.array(IssueSchema)
					);
		const found: GoCarrier[] = [];
		for (const i of raw) {
			if (i.pull_request !== undefined) continue;
			const base = {
				id: this.idOfRaw(i, this.repo),
				title: i.title,
				body: i.body ?? '',
				assignees: (i.assignees ?? []).map((a) => a.login)
			};
			if ((i.sub_issues_summary?.total ?? 0) > 0) found.push({ ...base, kind: 'feature' });
			else if (i.parent_issue_url) {
				const repo = repoOfApiUrl(i.parent_issue_url) ?? this.repo;
				// `idOf` of an issue in a repo this Tracker does not reach is its number alone, which names another issue here
				found.push({
					...base,
					kind: 'ticket',
					...(this.reaches(repo) ? { feature: this.idOf(repo, numberOf(i.parent_issue_url)) } : {})
				});
			} else if (isLone(i)) found.push({ ...base, kind: 'lone' });
		}
		return found;
	}

	// Whether the Tracker reads the issues of `repo`: its own, or with `reach` "owner" any repo of the owner.
	private reaches(repo: string): boolean {
		return this.reachOwner === null ? same(repo, this.repo) : same(ownerOf(repo), this.reachOwner);
	}

	// The id of an issue another one links to, or `owner/name#N` for one in a repo this Tracker does not reach, as its number alone names another issue here.
	private linkedId(repo: string, number: number): ItemId {
		return this.reaches(repo) ? this.idOf(repo, number) : `${repo}#${String(number)}`;
	}

	// Every open issue, oldest first, of the Tracker's own repo, or with `reach` "owner" of every repo of the owner. The list gives all but the comments and the blockers, which one GraphQL query for each 50 issues reads; an issue with more than a hundred of either, or one that query left out, is read alone.
	async openItems(): Promise<OpenItem[]> {
		const order = { sort: 'created', direction: 'asc' } as const;
		const what = 'list the open issues';
		const schema = z.array(OpenIssueSchema);
		const listed =
			this.reachOwner === null
				? await this.api.everyPage(
						what,
						`repos/${this.repo}/issues?${new URLSearchParams({ state: 'open', ...order }).toString()}`,
						schema,
						(page) => page
					)
				: await this.ofOwner(`${what} across ${this.reachOwner}`, null, order, schema);
		const issues = listed
			.filter((i) => i.pull_request === undefined)
			.map((raw) => ({
				raw,
				at: this.place(this.repoOfRaw(raw, this.repo), String(raw.number))
			}));
		const talks = await readIssues(
			this.api,
			'read the comments and blockers of the open issues',
			issues.map((i) => i.at),
			TALK_FIELDS,
			TalkSchema
		);
		const found: OpenItem[] = [];
		for (const { raw, at } of issues) {
			const talk = talks.get(keyOf(at));
			const author = raw.user?.login ?? '';
			const parent = raw.parent_issue_url;
			found.push({
				id: this.idOf(at.repo, raw.number),
				title: raw.title,
				body: raw.body ?? '',
				author,
				// a deleted account has no access to ask GitHub for
				trusted:
					author !== '' && (await this.trustOf(at.repo).isTrusted(author, raw.author_association)),
				comments: await this.trustedComments(at.repo, await this.everyComment(at, talk)),
				labels: raw.labels.map((l) => l.name),
				signals: this.signalsOf(raw),
				milestone: raw.milestone?.title ?? null,
				parent: parent ? this.linkedId(repoOfApiUrl(parent) ?? at.repo, numberOf(parent)) : null,
				children: raw.sub_issues_summary?.total ?? 0,
				blockedBy: await this.everyBlocker(at, talk),
				createdAt: raw.created_at,
				updatedAt: raw.updated_at
			});
		}
		return found;
	}

	// All the comments of the issue: those `talk` holds when it holds them all, else each page of them.
	private async everyComment(
		at: Place,
		talk: z.infer<typeof TalkSchema> | undefined
	): Promise<SaidComment[]> {
		if (talk !== undefined && talk.comments.totalCount <= talk.comments.nodes.length)
			return talk.comments.nodes.map(nodeComment);
		const raw = await this.api.everyPage(
			`list the comments on ${at.ref}`,
			`${at.path}/comments`,
			z.array(CommentSchema),
			(page) => page
		);
		return raw.map(restComment);
	}

	// All that blocks the issue, as `everyComment` reads its comments.
	private async everyBlocker(
		at: Place,
		talk: z.infer<typeof TalkSchema> | undefined
	): Promise<Blocker[]> {
		if (talk !== undefined && talk.blockedBy.totalCount <= talk.blockedBy.nodes.length) {
			return talk.blockedBy.nodes.map((b) => ({
				id: this.linkedId(b.repository.nameWithOwner, b.number),
				open: b.state === 'OPEN'
			}));
		}
		const raw = await this.api.everyPage(
			`list what blocks ${at.ref}`,
			`${at.path}/dependencies/blocked_by`,
			z.array(IssueSchema),
			(page) => page
		);
		return raw.map((i) => ({
			id: this.linkedId(this.repoOfRaw(i, at.repo), i.number),
			open: i.state === 'open'
		}));
	}

	// The login that last put the Go label on the issue, from the issue's events, oldest first; null when no event says, such as a label put on before GitHub kept the event, or by an account since deleted.
	async goGivenBy(id: ItemId): Promise<string | null> {
		const at = this.at(id);
		const events = await this.api.everyPage(
			`list the events of ${at.ref}`,
			`${at.path}/events`,
			z.array(EventSchema),
			(page) => page
		);
		// label names are case-insensitive on GitHub
		const go = this.names.go.toLowerCase();
		const given = events.findLast(
			(e) => e.event === 'labeled' && e.label?.name.toLowerCase() === go
		);
		return given?.actor?.login ?? null;
	}

	// the issues whose body holds the Source's marker, open or closed, oldest first
	async featuresFrom(source: string): Promise<SourcedFeature[]> {
		const q = `repo:${this.repo} is:issue in:body "${markerSearch(source)}"`;
		// a search reaches 1,000 results: newest first keeps today's, and the open ones are asked for alone so an old one is not lost
		const found = new Map<number, Found[number]>();
		for (const query of [q, `${q} is:open`]) {
			for (const item of await this.search(
				`search the issues of Source ${source}`,
				query,
				'desc'
			)) {
				found.set(item.number, item);
			}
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

	// Every page of an issue search, by when each was made: newest first (desc) or oldest first (asc).
	private async search(what: string, q: string, order: 'asc' | 'desc'): Promise<Found> {
		const found: Found = [];
		for (let page = 1; page <= SEARCH_PAGES; page += 1) {
			const query = new URLSearchParams({
				q,
				sort: 'created',
				order,
				per_page: '100',
				page: String(page)
			});
			const got = await this.api.parse(what, [`search/issues?${query.toString()}`], SearchSchema);
			found.push(...got.items);
			if (got.items.length < 100) break;
		}
		return found;
	}

	// The open issues of every repo of the owner, assigned to `person`, or with null whoever they are assigned to. As a person it is GitHub's one list across repos (`GET /issues`), kept to the owner, whose `assigned` is the signed-in login's. GitHub has no such list for a Nightjar App (it answers 404), so the App reads each repo it is installed on.
	private async ofOwner<T extends RawIssue>(
		what: string,
		person: string | null,
		order: IssueOrder,
		schema: z.ZodType<T[]>
	): Promise<T[]> {
		if (this.actingLogin !== undefined) return this.ofInstalled(what, person, order, schema);
		const query = new URLSearchParams({
			state: 'open',
			filter: person === null ? 'all' : 'assigned',
			...order
		});
		const raw = await this.api.everyPage(
			what,
			`issues?${query.toString()}`,
			schema,
			(page) => page
		);
		return raw.filter((i) => {
			const repo = i.repository_url === undefined ? null : repoOfApiUrl(i.repository_url);
			return repo !== null && same(ownerOf(repo), this.reachOwner ?? '');
		});
	}

	// `ofOwner` for a Nightjar App: the issues of each repo of the owner it is installed on, in one order as the list across repos gives them.
	private async ofInstalled<T extends RawIssue>(
		what: string,
		person: string | null,
		order: IssueOrder,
		schema: z.ZodType<T[]>
	): Promise<T[]> {
		const query = new URLSearchParams({
			state: 'open',
			...(person === null ? {} : { assignee: person }),
			...order
		});
		const repos = await installedRepos(this.gh, this.reachOwner ?? ownerOf(this.repo));
		const lists = await Promise.all(
			repos
				.filter((r) => r.mayHoldIssues)
				.map((r) =>
					this.api.everyPage(
						`${what}, in ${r.name}`,
						`repos/${r.name}/issues?${query.toString()}`,
						schema,
						(page) => page
					)
				)
		);
		const at = (i: T) => {
			const said = i[`${order.sort}_at`];
			return typeof said === 'string' ? said : '';
		};
		const sign = order.direction === 'asc' ? 1 : -1;
		return lists.flat().sort((a, b) => sign * at(a).localeCompare(at(b)));
	}

	// The open issues of every repo of the owner that `person` is an assignee of; as a person, those of the signed-in login alone.
	private async acrossOwner<T extends RawIssue>(
		person: string,
		order: IssueOrder,
		schema: z.ZodType<T[]>
	): Promise<T[]> {
		const raw = await this.ofOwner(
			`list the issues assigned to ${person} across ${this.reachOwner ?? this.repo}`,
			person,
			order,
			schema
		);
		return raw.filter((i) => (i.assignees ?? []).some((a) => same(a.login, person)));
	}

	// the open Features assigned to `person` that carry the label, oldest first
	private async featuresWith(person: string, label: string): Promise<Feature[]> {
		const raw =
			this.reachOwner === null
				? await this.api.parse(
						'list the assigned issues',
						[
							`repos/${this.repo}/issues?${new URLSearchParams({ state: 'open', labels: label, assignee: person, sort: 'created', direction: 'asc', per_page: '100' }).toString()}`
						],
						z.array(IssueSchema)
					)
				: await this.acrossOwner(
						person,
						{ labels: label, sort: 'created', direction: 'asc' },
						z.array(IssueSchema)
					);
		for (const i of raw) this.remember(i);
		return raw
			.filter(
				(i) => i.pull_request === undefined && ((i.sub_issues_summary?.total ?? 0) > 0 || isLone(i))
			)
			.map((i) => this.toFeature(i, this.repo));
	}

	// Every page of the person's open issues, newest update first, so the total counts them all; a Signal is a label the list cannot leave out, so it is read here.
	async shelf(person: string, max: number): Promise<Shelf> {
		const params = { sort: 'updated', direction: 'desc' } as const;
		const raw =
			this.reachOwner === null
				? await this.api.everyPage(
						`list the issues assigned to ${person}`,
						`repos/${this.repo}/issues?${new URLSearchParams({ state: 'open', assignee: person, ...params }).toString()}`,
						z.array(UpdatedIssueSchema),
						(page) => page
					)
				: await this.acrossOwner(person, params, z.array(UpdatedIssueSchema));
		const shelved = raw.filter(
			(i) =>
				i.pull_request === undefined &&
				!i.parent_issue_url &&
				featureSignals(this.signalsOf(i)).length === 0
		);
		for (const i of shelved) this.remember(i);
		return {
			features: shelved.slice(0, max).map((i) => ({
				...this.toFeature(i, this.repo),
				hasTickets: (i.sub_issues_summary?.total ?? 0) > 0,
				updated: i.updated_at
			})),
			total: shelved.length
		};
	}

	// the sub-issue summary of every issue the lists gave, so counting a listed Feature costs no call
	private remember(raw: RawIssue): void {
		const count = countOf(raw);
		const id = this.idOfRaw(raw, this.repo);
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
					count = countOf(await this.read(this.at(id)));
				} catch {
					count = null;
				}
			}
			found.set(id, count);
		}
		return found;
	}

	private read(at: Place): Promise<RawIssue> {
		return this.api.parse(`read issue ${at.ref}`, [at.path], IssueSchema);
	}

	async feature(id: ItemId): Promise<Feature> {
		const at = this.at(id);
		return this.toFeature(await this.read(at), at.repo);
	}

	async standing(id: ItemId): Promise<Standing> {
		const at = this.at(id);
		const raw = await this.read(at);
		const parent =
			raw.sub_issues_summary?.total === 0 && raw.parent_issue_url
				? this.idOf(repoOfApiUrl(raw.parent_issue_url) ?? at.repo, numberOf(raw.parent_issue_url))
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
		const at = this.at(id);
		const raw = await this.read(at);
		if ((raw.sub_issues_summary?.total ?? 0) > 0) return this.toFeature(raw, at.repo);
		return raw.parent_issue_url
			? this.feature(
					this.idOf(repoOfApiUrl(raw.parent_issue_url) ?? at.repo, numberOf(raw.parent_issue_url))
				)
			: null;
	}

	async tickets(featureId: ItemId): Promise<Ticket[]> {
		const at = this.at(featureId);
		const self = await this.read(at);
		// a lone issue is its own Ticket, ready by being given the Go
		if (isLone(self)) {
			const id = this.idOf(at.repo, self.number);
			return [
				loneTicket(
					{ id, title: self.title, body: self.body ?? '' },
					this.signalsOf(self),
					await this.blockedBy(id),
					self.state === 'open'
				)
			];
		}
		return this.asTickets(await this.subIssues(at), at.repo);
	}

	private subIssues(at: Place): Promise<RawIssue[]> {
		return this.api.parse(
			`list the sub-issues of ${at.ref}`,
			[`${at.path}/sub_issues?${PAGE}`],
			z.array(IssueSchema)
		);
	}

	// Sub-issues as Tickets, each with its blockers; `asked` is the repo of the issue they are sub-issues of.
	private async asTickets(children: readonly RawIssue[], asked: string): Promise<Ticket[]> {
		const tickets: Ticket[] = [];
		for (const child of children) {
			const id = this.idOfRaw(child, asked);
			tickets.push({
				id,
				title: child.title,
				body: child.body ?? '',
				open: child.state === 'open',
				signals: this.signalsOf(child),
				blockedBy: await this.blockedBy(id)
			});
		}
		return tickets;
	}

	private async blockedBy(id: ItemId) {
		const at = this.at(id);
		const raw = await this.api.parse(
			`list what blocks ${at.ref}`,
			[`${at.path}/dependencies/blocked_by?${PAGE}`],
			z.array(IssueSchema)
		);
		return raw.map((i) => ({ id: this.idOfRaw(i, at.repo), open: i.state === 'open' }));
	}

	// Each comment's author is trusted by factory.json's trusted list, else by write access to the repo the issue lives in.
	async comments(id: ItemId): Promise<Comment[]> {
		const at = this.at(id);
		const raw = await this.api.parse(
			`list the comments on ${at.ref}`,
			[`${at.path}/comments?${PAGE}`],
			z.array(CommentSchema)
		);
		return this.trustedComments(at.repo, raw.map(restComment));
	}

	private async trustedComments(repo: string, raw: readonly SaidComment[]): Promise<Comment[]> {
		const trust = this.trustOf(repo);
		const comments: Comment[] = [];
		for (const { association, ...c } of raw) {
			comments.push({ ...c, trusted: await trust.isTrusted(c.author, association) });
		}
		return comments;
	}

	// Each issue of `ids` in one GraphQL query for each MANY (src/github/many.ts), with a second for the blockers of the Tickets that have some.
	async readMany(ids: readonly ItemId[], ask: ManyAsk): Promise<Map<ItemId, ManyRead>> {
		const places = new Map<ItemId, Place>();
		for (const id of ids) {
			try {
				places.set(id, this.at(id));
			} catch {
				// no issue of this Tracker: left out
			}
		}
		const fields = [
			ISSUE_FIELDS,
			...(ask.comments === true ? [COMMENT_FIELDS] : []),
			...(ask.tickets === true ? [TICKET_FIELDS] : []),
			...(ask.state === true ? [STATE_FIELDS] : [])
		].join(' ');
		const nodes = await readIssues(
			this.api,
			'read the issues',
			[...places.values()],
			fields,
			IssueNodeSchema
		);
		const read = [...places.values()].flatMap((at): [Place, IssueNode][] => {
			const node = nodes.get(keyOf(at));
			return node === undefined ? [] : [[at, node]];
		});
		const blockers = ask.tickets === true ? await this.blockersOf(read) : null;
		const found = new Map<ItemId, ManyRead>();
		for (const [id, at] of places) {
			const node = nodes.get(keyOf(at));
			if (node === undefined) continue;
			const tickets = blockers === null ? undefined : this.outline(node, at, blockers);
			// a Ticket whose blockers could not be read leaves its Feature's Tickets unknown
			if (tickets === null) continue;
			found.set(id, {
				feature: this.featureOfNode(node, at),
				standing: this.standingOfNode(node),
				...(ask.comments === true ? { comments: await this.commentsOfNode(node, at.repo) } : {}),
				...(tickets === undefined ? {} : { tickets }),
				...(ask.featureOf === true ? { featureOf: this.ownerOfNode(node, at) } : {}),
				...(ask.state === true ? this.stateOfNode(node) : {})
			});
		}
		return found;
	}

	// as `openItems` gives the same values; its Tickets are the sub-issues a Shortlist reads as part of it (src/shortlist-gather.ts): open, in a repo this Tracker reads, and no Feature of their own
	private stateOfNode(node: IssueNode): { state?: ItemState } {
		if (node.updatedAt === undefined) return {};
		const open = (node.subIssues?.nodes ?? []).filter(
			(s) =>
				s.state === 'OPEN' &&
				this.reaches(s.repository.nameWithOwner) &&
				isTicketUnder({ body: s.body ?? '', children: s.subIssuesSummary?.total ?? 0 }, node.body)
		);
		return {
			state: {
				updatedAt: node.updatedAt,
				labels: (node.labels?.nodes ?? []).map((l) => l.name),
				milestone: node.milestone?.title ?? null,
				tickets: open.map((s) => ({
					id: this.idOf(s.repository.nameWithOwner, s.number),
					updatedAt: s.updatedAt ?? ''
				}))
			}
		};
	}

	// as `featureOf` reads it from REST: the issue itself when it has sub-issues, else its sub-issue parent, else none
	private ownerOfNode(node: IssueNode, at: Place): ItemId | null {
		if (node.subIssuesSummary.total > 0) return this.idOf(at.repo, node.number);
		return node.parent === null
			? null
			: this.idOf(node.parent.repository.nameWithOwner, node.parent.number);
	}

	// as `isLone` reads an issue from REST
	private loneNode(node: IssueNode): boolean {
		return node.subIssuesSummary.total === 0 && node.parent === null;
	}

	private featureOfNode(node: IssueNode, at: Place): Feature {
		return {
			id: this.idOf(at.repo, node.number),
			title: node.title,
			body: node.body,
			...(this.loneNode(node) ? { lone: true as const } : {})
		};
	}

	// as `standing` reads it from REST
	private standingOfNode(node: IssueNode): Standing {
		const parent =
			node.subIssuesSummary.total === 0 && node.parent !== null
				? this.idOf(node.parent.repository.nameWithOwner, node.parent.number)
				: undefined;
		return {
			assignees: node.assignees.nodes.map((a) => a.login),
			signals: signalsFrom(
				(node.labels?.nodes ?? []).map((l) => l.name),
				this.names
			),
			...(parent === undefined ? {} : { parent }),
			...(node.state === 'CLOSED' ? { closed: true as const } : {})
		};
	}

	private commentsOfNode(node: IssueNode, repo: string): Promise<Comment[]> {
		return this.trustedComments(repo, (node.comments?.nodes ?? []).map(nodeComment));
	}

	// The blockers of each issue `read` that has some: a lone issue's own, and each sub-issue's; by `keyOf`.
	private async blockersOf(read: readonly [Place, IssueNode][]): Promise<Map<string, Blocker[]>> {
		const asked: IssueAt[] = [];
		for (const [at, node] of read) {
			if (this.loneNode(node) && (node.issueDependenciesSummary?.totalBlockedBy ?? 0) > 0)
				asked.push(at);
			for (const sub of node.subIssues?.nodes ?? []) {
				if (sub.issueDependenciesSummary.totalBlockedBy > 0)
					asked.push({ repo: sub.repository.nameWithOwner, n: String(sub.number) });
			}
		}
		const found = new Map<string, Blocker[]>();
		if (asked.length === 0) return found;
		const lists = await readIssues(
			this.api,
			'list what blocks the Tickets',
			asked,
			BLOCKER_FIELDS,
			BlockersSchema
		);
		for (const [key, { blockedBy }] of lists) {
			found.set(
				key,
				blockedBy.nodes.map((b) => ({
					id: this.idOf(b.repository.nameWithOwner, b.number),
					open: b.state === 'OPEN'
				}))
			);
		}
		return found;
	}

	// The node's Tickets in outline, as `tickets` gives them: a lone issue is its own; null when a Ticket has blockers that were not read.
	private outline(
		node: IssueNode,
		at: Place,
		blockers: ReadonlyMap<string, readonly Blocker[]>
	): TicketOutline[] | null {
		const blockedBy = (where: IssueAt, count: number): readonly Blocker[] | null =>
			count === 0 ? [] : (blockers.get(keyOf(where)) ?? null);
		if (this.loneNode(node)) {
			const own = blockedBy(at, node.issueDependenciesSummary?.totalBlockedBy ?? 0);
			if (own === null) return null;
			const id = this.idOf(at.repo, node.number);
			return [{ id, title: node.title, open: node.state === 'OPEN', blockedBy: own }];
		}
		const tickets: TicketOutline[] = [];
		for (const sub of node.subIssues?.nodes ?? []) {
			const where = { repo: sub.repository.nameWithOwner, n: String(sub.number) };
			const own = blockedBy(where, sub.issueDependenciesSummary.totalBlockedBy);
			if (own === null) return null;
			tickets.push({
				id: this.idOf(where.repo, sub.number),
				title: sub.title,
				open: sub.state === 'OPEN',
				blockedBy: own
			});
		}
		return tickets;
	}

	// The issues (or pull requests) the body and comments refer to as `#12`, `o/r#12` or a link, in the repo the issue lives in, each read with its comments. Only these are read: what they refer to is not followed. A reference GitHub does not answer for is skipped, and the tries are capped, as anyone may write a thousand references.
	async referenced(id: ItemId, max: number): Promise<ReferencedItem[]> {
		const at = this.at(id);
		const subject = await this.feature(id);
		const texts = [subject.body, ...(await this.comments(id)).map((c) => c.body)];
		const candidates = [...new Set(texts.flatMap((text) => referencesIn(text, at.repo)))].filter(
			(r) => r !== at.n
		);
		const found: ReferencedItem[] = [];
		for (const ref of candidates.slice(0, max * REFERENCE_TRIES)) {
			if (found.length >= max) break;
			try {
				const raw = await this.read(this.place(at.repo, ref));
				const refId = this.idOf(at.repo, raw.number);
				found.push({
					id: refId,
					title: raw.title,
					body: raw.body ?? '',
					comments: await this.comments(refId)
				});
			} catch {
				// one that cannot be read is left out, and the next is read in its place
			}
		}
		return found;
	}

	trusts(person: string): Promise<boolean> {
		return this.trustOf(this.repo).isTrusted(person);
	}

	// GitHub drops an assignee it cannot assign without a word, so the answer is read for them.
	async assign(id: ItemId, person: string): Promise<void> {
		const at = this.at(id);
		const got = await this.api.parse(
			`assign ${at.ref} to ${person}`,
			['-X', 'POST', `${at.path}/assignees`, '-f', `assignees[]=${person}`],
			IssueSchema
		);
		const held = (got.assignees ?? []).some((a) => same(a.login, person));
		if (!held) {
			throw new GitHubFailure(
				`GitHub did not assign ${at.ref} to ${person}, who cannot be assigned issues on ${at.repo}.`
			);
		}
	}

	async addSignal(id: ItemId, signal: Signal): Promise<void> {
		const at = this.at(id);
		const label = this.names[signal];
		await this.api.call(`label ${at.ref} ${label}`, [
			'-X',
			'POST',
			`${at.path}/labels`,
			'-f',
			`labels[]=${label}`
		]);
	}

	// The Nightjar mark as an issue label; GitHub takes a label the issue already has without a fault, and makes a label the repo lacks.
	async addMark(id: ItemId): Promise<void> {
		const at = this.at(id);
		await this.api.call(`label ${at.ref} ${this.mark}`, [
			'-X',
			'POST',
			`${at.path}/labels`,
			'-f',
			`labels[]=${this.mark}`
		]);
	}

	// The issue statuses Nightjar writes (Todo, In progress, In review) of `repo`, the Tracker's own by default, by name. Read once per repo; a read that failed is not kept, so the next asks again. Throws a GitHubFailure naming what the repo lacks.
	issueStatuses(repo: string = this.repo): Promise<ReadonlyMap<string, IssueStatus>> {
		const key = repo.toLowerCase();
		let read = this.statuses.get(key);
		if (read === undefined) {
			read = this.readStatuses(repo).catch((fault: unknown) => {
				this.statuses.delete(key);
				throw fault;
			});
			this.statuses.set(key, read);
		}
		return read;
	}

	private async readStatuses(repo: string): Promise<ReadonlyMap<string, IssueStatus>> {
		const listed = await this.api.find(
			'list the issue statuses',
			[`repos/${repo}/planning-statuses`],
			z.array(IssueStatusSchema)
		);
		if (listed === null) {
			throw new GitHubFailure(
				`${repo} has no issue statuses (GitHub answered 404 to planning-statuses). Turn issue statuses on for the repo (a public preview feature), or take issueStatus out of factory.json.`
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
				`The issue statuses of ${repo} lack ${missing.join(' and ')} (it has ${listed.map((s) => s.name).join(', ') || 'none'}). Add ${missing.length === 1 ? 'it' : 'them'} to the repo's issue statuses, or take issueStatus out of factory.json.`
			);
		}
		return found;
	}

	// Writes the issue's own status (docs/adr/0043). Only Todo, In progress and In review are ever sent, never Done, Not planned or Duplicate, which would close the issue. A closed issue is left alone: a status of another category would reopen it.
	async mirrorStanding(id: ItemId, standing: MirroredStanding): Promise<void> {
		const at = this.at(id);
		// a Tracker module's caller may pass what the type forbids
		if (!Object.hasOwn(STATUS_OF, standing)) {
			throw new GitHubFailure(`${standing} is no Standing to write to ${at.ref}'s status.`);
		}
		const name = STATUS_OF[standing];
		const status = (await this.issueStatuses(at.repo)).get(name);
		if (status === undefined) throw new GitHubFailure(`${at.repo} has no issue status ${name}.`);
		const now = await this.read(at);
		if (now.state === 'closed') return;
		// GitHub takes the status's name, not its id (docs.github.com/en/rest/issues/issues#update-an-issue)
		const written = await this.api.parse(
			`set the status of ${at.ref} to ${name}`,
			['-X', 'PATCH', at.path, '-f', `status=${status.name}`],
			StatusWrittenSchema
		);
		// a status GitHub did not take is no write
		const left = written.status?.name;
		if (left !== undefined && left !== status.name) {
			throw new GitHubFailure(
				`GitHub left ${at.ref} in ${left} after it was asked to set ${name}.`
			);
		}
	}

	async removeSignal(id: ItemId, signal: Signal): Promise<void> {
		const at = this.at(id);
		const label = this.names[signal];
		const got = await this.api.raw([
			'-X',
			'DELETE',
			`${at.path}/labels/${encodeURIComponent(label)}`
		]);
		if (!got.ok && !/404|Label does not exist/.test(got.err + got.out)) {
			throw new GitHubFailure(`gh could not take ${label} off ${at.ref}: ${firstLine(got.err)}`);
		}
	}

	// The comment's own address, which GitHub answers with.
	async comment(id: ItemId, body: string): Promise<string | undefined> {
		const at = this.at(id);
		const made = await this.api.call(`comment on ${at.ref}`, [
			'-X',
			'POST',
			`${at.path}/comments`,
			'-f',
			`body=${body}`
		]);
		const url = z.looseObject({ html_url: z.string() }).safeParse(made);
		return url.success ? url.data.html_url : undefined;
	}

	// Every page of the comments is read, so a note made among more than one page's worth is still found. A note the owner wrote before a Nightjar App acted for them is never edited: the App posts its own, which the caller carried the old note's Earlier runs into (docs/adr/0051).
	async statusNote(id: ItemId, body: string): Promise<void> {
		const at = this.at(id);
		const me = await this.me();
		const listed = await this.api.everyPage(
			`list the comments on ${at.ref}`,
			`${at.path}/comments`,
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
		await this.api.call(`edit the Status note on ${at.ref}`, [
			'-X',
			'PATCH',
			`repos/${at.repo}/issues/comments/${String(found.id)}`,
			'-f',
			`body=${body}`
		]);
	}

	// Closed as completed, the way a person closes an issue that is done. One already closed is left as it is, so an issue a person ruled out as not planned stays so.
	async closeFeature(id: ItemId): Promise<void> {
		await this.closeItem(id, 'done');
	}

	// One already closed is left as it is, with the reason it was closed for.
	async closeItem(id: ItemId, as: ClosedAs): Promise<void> {
		const at = this.at(id);
		const raw = await this.read(at);
		if (raw.state === 'closed') return;
		const [said, reason] =
			as === 'done' ? ['completed', 'completed'] : ['not planned', 'not_planned'];
		const closed = await this.api.parse(
			`close ${at.ref} as ${said}`,
			['-X', 'PATCH', at.path, '-f', 'state=closed', '-f', `state_reason=${reason}`],
			IssueSchema
		);
		if (closed.state !== 'closed') {
			throw new GitHubFailure(`GitHub left ${at.ref} still open after it was asked to close it.`);
		}
	}

	// The title and body only; the state, the labels and the assignees stay as they are.
	async rewriteFeature(id: ItemId, { title, body }: ItemText): Promise<void> {
		const at = this.at(id);
		await this.api.parse(
			`rewrite ${at.ref}`,
			['-X', 'PATCH', at.path, '-f', `title=${title}`, '-f', `body=${body}`],
			IssueSchema
		);
	}

	// `#N` for an issue of the Tracker's own repo, `owner/name#N` for one of another repo.
	reference(id: ItemId): TicketReference {
		return { id, text: this.at(id).ref };
	}

	// A Feature is opened in the Tracker's own repo.
	async createFeature(text: ItemText): Promise<ItemId> {
		return this.idOf(this.repo, await this.open(this.repo, text));
	}

	private async open(repo: string, { title, body }: ItemText): Promise<number> {
		const made = await this.api.parse(
			`open the issue ${title}`,
			['-X', 'POST', `repos/${repo}/issues`, '-f', `title=${title}`, '-f', `body=${body}`],
			IssueSchema
		);
		return made.number;
	}

	// A Ticket is opened in the repo its Feature lives in.
	async createTicket(featureId: ItemId, ticket: ItemText): Promise<ItemId> {
		const feature = this.at(featureId);
		const id = this.idOf(feature.repo, await this.open(feature.repo, ticket));
		await this.adopt(feature, id);
		return id;
	}

	// Makes issue `child` the last sub-issue of `parent`, which may live in another repo of the owner.
	private async adopt(parent: Place, child: ItemId): Promise<void> {
		await this.api.call(`make ${this.at(child).ref} a sub-issue of ${parent.ref}`, [
			'-X',
			'POST',
			`${parent.path}/sub_issues`,
			'-F',
			`sub_issue_id=${String(await this.databaseId(child))}`
		]);
	}

	// A Sweep (docs/adr/0026) is any issue with a `**Repos:**` line, which `nightjar sweep` reads for itself; under it, a sub-issue with a `**Repo:**` line is a Feature and the rest are its Tickets, as GitHub has no work item types. A pull request is none.
	async sweep(id: ItemId): Promise<Sweep | string> {
		const at = this.at(id);
		const self = await this.read(at);
		if (self.pull_request !== undefined) {
			return `${at.ref} is a pull request; a Sweep is an issue with a \`**Repos:**\` line.`;
		}
		const children = await this.subIssues(at);
		const isFeature = (c: RawIssue) => repoOf(c.body ?? '') !== null;
		return {
			id: this.idOf(at.repo, self.number),
			title: self.title,
			body: self.body ?? '',
			tickets: await this.asTickets(
				children.filter((c) => !isFeature(c)),
				at.repo
			),
			features: children.filter(isFeature).map((c) => ({
				id: this.idOfRaw(c, at.repo),
				title: c.title,
				body: c.body ?? ''
			}))
		};
	}

	// The Feature is opened in the repo its `**Repo:**` line names, a repo of the owner, and made the last sub-issue of the Sweep, which may live in another (docs/adr/0026). With `reach` "repo" only the Tracker's own repo may be named.
	async createFeatureUnder(sweep: ItemId, feature: ItemText): Promise<ItemId> {
		const parent = this.at(sweep);
		const repo = this.repoNamedIn(feature.body);
		const id = this.idOf(repo, await this.open(repo, feature));
		try {
			await this.adopt(parent, id);
		} catch (fault) {
			// GitHub opens an issue and adopts it in two calls; the issue opened stays outside the Sweep, and `nightjar sweep` run again would open a second, so the fault names it
			const opened = this.at(id).ref;
			throw new GitHubFailure(
				`opened ${opened} but could not make it a sub-issue of ${parent.ref} (${why(fault)}); add it under the Sweep by hand, or close it, before running \`nightjar sweep\` again`
			);
		}
		return id;
	}

	// The full name of the repo a Feature's `**Repo:**` line names, which must be one the Tracker reaches.
	private repoNamedIn(body: string): string {
		const named = repoOf(body);
		if (named === null || 'fault' in named) {
			throw new GitHubFailure(
				'A Feature under a Sweep names the repo it is made in with a `**Repo:**` line, and this one names none.'
			);
		}
		const full = inProject(named.repo, this.repo);
		if (full === null) {
			throw new GitHubFailure(`${named.repo} is no repo of ${ownerOf(this.repo)}.`);
		}
		if (this.reachOwner === null && !same(full, this.repo)) {
			throw new GitHubFailure(
				`${full} is not ${this.repo}, the one repo this Tracker reads with tracker.reach "repo".`
			);
		}
		return same(full, this.repo) ? this.repo : full;
	}

	// The open Sweeps, oldest first: the issue search finds the open issues of the owner (of the Tracker's own repo, with `reach` "repo") whose body holds `Repos`, and the `**Repos:**` line itself is read from each.
	async sweeps(): Promise<ItemId[]> {
		const scope =
			this.reachOwner === null ? `repo:${this.repo}` : await this.ownerScope(this.reachOwner);
		const found = await this.search(
			'find the issues that are Sweeps',
			`${scope} is:issue is:open in:body "Repos"`,
			'asc'
		);
		return found
			.filter(
				(i) => i.pull_request === undefined && i.state === 'open' && reposOf(i.body ?? '') !== null
			)
			.map((i) => this.idOfRaw(i, this.repo));
	}

	// How the issue search names every repo of `owner`: `org:` for an organization, `user:` for a person.
	private async ownerScope(owner: string): Promise<string> {
		const account = await this.api.parse(
			`read the account ${owner}`,
			[`users/${owner}`],
			AccountSchema
		);
		return `${account.type === 'Organization' ? 'org' : 'user'}:${owner}`;
	}

	async block(id: ItemId, blocker: ItemId): Promise<void> {
		const at = this.at(id);
		await this.api.call(`mark ${at.ref} blocked by ${this.at(blocker).ref}`, [
			'-X',
			'POST',
			`${at.path}/dependencies/blocked_by`,
			'-F',
			`issue_id=${String(await this.databaseId(blocker))}`
		]);
	}

	// GitHub's own id of issue `id`, which the sub-issue and dependency calls take.
	private async databaseId(id: ItemId): Promise<number> {
		const at = this.at(id);
		const raw = await this.read(at);
		if (raw.id === undefined) throw new GitHubFailure(`GitHub gave no id for ${at.ref}.`);
		return raw.id;
	}
}
