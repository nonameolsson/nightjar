// Azure DevOps Boards as a Tracker: a work item's state is read and set only to close a Feature Nightjar made (`closeFeature`); no Signal is ever a state (docs/adr/0002).
import { z } from 'zod';
import {
	DEFAULT_MARK,
	featureSignals,
	signalsFrom,
	type Signal,
	type SignalNames
} from '../signals.js';
import { unfoldedWriteUp } from '../exploration-fold.js';
import { unfoldedDetails } from '../hand-back.js';
import { unfoldedEarlier } from '../status-note.js';
import { rankOrder } from '../ticket-making.js';
import type {
	Account,
	Blocker,
	Comment,
	Feature,
	FeatureWriter,
	GoCarrier,
	ItemId,
	ItemText,
	ReferencedItem,
	Shelf,
	Standing,
	Sweep,
	SweepMaker,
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
import { reposOf } from '../repo-line.js';
import { markerSearch } from '../template.js';
import { AzureDevOpsFailure, type AzureDevOpsApi } from './api.js';
import { referencesIn } from './references.js';
import { plainText } from './text.js';
import { AzureTrust, IdentityRefSchema, same } from './trust.js';

// What the Azure Boards Tracker reads from `factory.json`'s `tracker`: its project, and the work item types that play a Feature and a Ticket.
export interface AzureBoardsSettings {
	readonly project: string;
	// the work item type that plays the Feature
	readonly featureType: string;
	// the work item type a Ticket is made as; without one, no Ticket is made
	readonly ticketType?: string | undefined;
}

const API = 'api-version=7.1';
// the Comments endpoint is preview-only
const COMMENTS_API = 'api-version=7.1-preview.4';
// the most ids one read of work items takes
const BATCH = 200;
// One page of 200 is all Nightjar reads: a Feature with more comments is no Feature for one run.
const COMMENTS_PAGE = 200;

const CHILD = 'System.LinkTypes.Hierarchy-Forward';
const PARENT = 'System.LinkTypes.Hierarchy-Reverse';
const PREDECESSOR = 'System.LinkTypes.Dependency-Reverse';
// Set when an item reaches a closed state of the team's process: whether it is closed, without reading the state.
const CLOSED_DATE = 'Microsoft.VSTS.Common.ClosedDate';
// Set on every change to an item: its fields, its links, its comments.
const CHANGED_DATE = 'System.ChangedDate';

const ItemSchema = z.looseObject({
	id: z.int(),
	fields: z.record(z.string(), z.unknown()),
	relations: z.array(z.looseObject({ rel: z.string(), url: z.string() })).nullish(),
	multilineFieldsFormat: z.record(z.string(), z.string()).nullish()
});

type Item = z.infer<typeof ItemSchema>;

const ItemsSchema = z.looseObject({ value: z.array(ItemSchema.nullable()) });

const WiqlSchema = z.looseObject({ workItems: z.array(z.looseObject({ id: z.int() })) });

// The updates of a work item: who made each, and, for one that changed the tags, the tags before and after.
const UpdatesSchema = z.looseObject({
	value: z.array(
		z.looseObject({
			revisedBy: IdentityRefSchema.nullish(),
			fields: z
				.looseObject({
					'System.Tags': z
						.looseObject({ oldValue: z.string().nullish(), newValue: z.string().nullish() })
						.optional()
				})
				.nullish()
		})
	)
});

// How many updates one read asks for.
const UPDATES_PAGE = 200;

// A level of the backlog: a higher rank is a higher level (Task 0, then the requirement level, the Feature level, the Epic level).
const BacklogLevelSchema = z.looseObject({
	rank: z.number(),
	workItemTypes: z.array(z.looseObject({ name: z.string() }))
});

const BacklogConfigurationSchema = z.looseObject({
	portfolioBacklogs: z.array(BacklogLevelSchema),
	requirementBacklog: BacklogLevelSchema,
	taskBacklog: BacklogLevelSchema
});

// The states of a work item type, each in the category Azure DevOps files it under.
const StatesSchema = z.looseObject({
	value: z.array(z.looseObject({ name: z.string(), category: z.string().nullish() }))
});

const CommentsSchema = z.looseObject({
	comments: z.array(
		z.looseObject({
			// the comment's id within its work item
			id: z.int().nullish(),
			text: z.string().nullish(),
			format: z.string().nullish(),
			createdBy: IdentityRefSchema.nullish(),
			createdDate: z.string()
		})
	)
});

// The work item number an id names; Azure DevOps has no other kind of id.
export function workItem(id: ItemId): number {
	if (!/^\d+$/.test(id)) throw new AzureDevOpsFailure(`${id} is no Azure DevOps work item number.`);
	return Number(id);
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

// The tags of a work item, as `System.Tags` holds them: "a; b".
const tagsOf = (item: Item): string[] =>
	text(item.fields['System.Tags'])
		.split(';')
		.map((t) => t.trim())
		.filter((t) => t !== '');

// The id a link names, from its address .../_apis/wit/workItems/<id>.
const linksWhere = (item: Item, wanted: (rel: string) => boolean): number[] =>
	(item.relations ?? []).flatMap((r) => {
		const id = wanted(r.rel) ? /\/workItems\/(\d+)$/i.exec(r.url)?.[1] : undefined;
		return id === undefined ? [] : [Number(id)];
	});

const linked = (item: Item, rel: string): number[] => linksWhere(item, (r) => r === rel);

// How many references are tried for each one asked for, so unreadable ones cost a bounded number of reads.
const REFERENCE_TRIES = 4;

// A team's process ranks its backlog by one of these; an item no one has ordered has neither.
const RANKS = ['Microsoft.VSTS.Common.StackRank', 'Microsoft.VSTS.Common.BacklogPriority'];

const rankOf = (item: Item): number | undefined => {
	for (const field of RANKS) {
		const value = item.fields[field];
		if (typeof value === 'number') return value;
	}
	return undefined;
};

const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;

// The built-in Tracker for Azure Boards: Features and Tickets are work items, and Signals are tags.
export class AzureBoardsTracker implements Tracker, FeatureWriter, SweepMaker {
	private readonly project: string;
	private readonly trust: AzureTrust;

	constructor(
		private readonly api: AzureDevOpsApi,
		private readonly settings: AzureBoardsSettings,
		private readonly names: SignalNames,
		// factory.json's trusted list; when set it replaces the Contributors default
		trusted?: readonly string[],
		// the Nightjar mark's name, factory.json's `mark`
		private readonly mark: string = DEFAULT_MARK
	) {
		this.project = encodeURIComponent(settings.project);
		this.trust = new AzureTrust(api, settings.project, trusted);
	}

	private signalsOf(item: Item): Signal[] {
		return signalsFrom(tagsOf(item), this.names);
	}

	private body(item: Item): string {
		const format = item.multilineFieldsFormat?.['System.Description'];
		return plainText(text(item.fields['System.Description']), format);
	}

	private toFeature(item: Item): Feature {
		return { id: String(item.id), title: text(item.fields['System.Title']), body: this.body(item) };
	}

	async me(): Promise<string> {
		return (await this.trust.me()).name;
	}

	// The name and identity id the trust check already reads.
	async account(): Promise<Account> {
		const { name, id } = await this.trust.me();
		return { name, id };
	}

	// The work items with these ids, each with its fields and links; `omit` leaves out one that cannot be read.
	private async items(ids: readonly number[], omit: boolean): Promise<Item[]> {
		const out: Item[] = [];
		for (let at = 0; at < ids.length; at += BATCH) {
			const batch = ids.slice(at, at + BATCH);
			const policy = omit ? '&errorPolicy=omit' : '';
			const got = await this.api.parse(
				`read work items ${batch.join(', ')}`,
				{
					method: 'GET',
					url: this.api.at(
						`_apis/wit/workitems?ids=${batch.join(',')}&$expand=relations${policy}&${API}`
					)
				},
				ItemsSchema
			);
			out.push(...got.value.filter((i) => i !== null));
		}
		return out;
	}

	private async item(id: number): Promise<Item> {
		const [found] = await this.items([id], false);
		if (found === undefined) {
			throw new AzureDevOpsFailure(`Azure DevOps answered no work item ${String(id)}.`);
		}
		return found;
	}

	async assignedFeatures(person: string): Promise<Feature[]> {
		return this.featuresWith(person, 'go');
	}

	// The WIQL here joins its clauses by AND only, so each Signal is asked for alone.
	waitingOn(person: string): Promise<WaitingFeature[]> {
		return waitingFrom((signal) => this.featuresWith(person, signal));
	}

	// The open Features assigned to `person` that carry the Signal, oldest first.
	private async featuresWith(person: string, signal: Signal): Promise<Feature[]> {
		const items = await this.assignedItems(
			person,
			`find the Features assigned with ${this.names[signal]}`,
			` AND [System.Tags] CONTAINS ${quoted(this.names[signal])}`
		);
		return items
			.filter(
				(i) =>
					i.fields[CLOSED_DATE] === undefined &&
					linked(i, CHILD).length > 0 &&
					this.signalsOf(i).includes(signal)
			)
			.sort((a, b) => a.id - b.id)
			.map((i) => this.toFeature(i));
	}

	// The WIQL here has no NOT, so the open ones with no Signal are read from every item of `featureType` assigned to `person`; a Feature with no Tickets is on the Shelf too.
	async shelf(person: string, max: number): Promise<Shelf> {
		const items = await this.assignedItems(person, `find the Features assigned to ${person}`, '');
		const shelved = items
			.filter(
				(i) => i.fields[CLOSED_DATE] === undefined && featureSignals(this.signalsOf(i)).length === 0
			)
			.map((i) => ({ item: i, updated: text(i.fields[CHANGED_DATE]) }))
			.sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated) || b.item.id - a.item.id);
		return {
			features: shelved.slice(0, max).map(({ item, updated }) => ({
				...this.toFeature(item),
				hasTickets: linked(item, CHILD).length > 0,
				updated
			})),
			total: shelved.length
		};
	}

	// The open work items assigned to `person` that carry the explore Signal and not the working Signal, oldest first. Any type will do: a Feature is explored as any work item is.
	async explorations(person: string): Promise<WaitingExploration[]> {
		const items = await this.assignedItems(
			person,
			`find the work items to explore, assigned with ${this.names.explore}`,
			` AND [System.Tags] CONTAINS ${quoted(this.names.explore)}`,
			false
		);
		return oldestFirst(
			items
				.filter((i) => {
					const signals = this.signalsOf(i);
					return (
						i.fields[CLOSED_DATE] === undefined &&
						signals.includes('explore') &&
						!signals.includes('working')
					);
				})
				.map((i) => ({
					id: String(i.id),
					title: text(i.fields['System.Title']),
					createdAt: text(i.fields['System.CreatedDate'])
				}))
		);
	}

	// Every work item assigned to `person`, open or closed, with its fields and links: of `featureType` unless `onlyFeatures` is false; `more` adds WIQL clauses.
	private async assignedItems(
		person: string,
		what: string,
		more: string,
		onlyFeatures = true
	): Promise<Item[]> {
		// @Me matches the signed-in person however the directory spells their name
		const assignee = same(person, await this.me()) ? '@Me' : quoted(person);
		const query =
			'SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project' +
			(onlyFeatures ? ` AND [System.WorkItemType] = ${quoted(this.settings.featureType)}` : '') +
			` AND [System.AssignedTo] = ${assignee}` +
			more +
			' ORDER BY [System.Id]';
		const found = await this.api.parse(
			what,
			{
				method: 'POST',
				url: this.api.at(`${this.project}/_apis/wit/wiql?${API}`),
				body: { query }
			},
			WiqlSchema
		);
		return this.items(
			found.workItems.map((w) => w.id),
			true
		);
	}

	// The Features of the Source's marker, open or closed, oldest first: WIQL finds the descriptions that hold it, and the marker itself is read from each.
	async featuresFrom(source: string): Promise<SourcedFeature[]> {
		const query =
			'SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project' +
			` AND [System.WorkItemType] = ${quoted(this.settings.featureType)}` +
			` AND [System.Description] CONTAINS ${quoted(markerSearch(source))}` +
			' ORDER BY [System.Id]';
		const found = await this.api.parse(
			`find the Features of Source ${source}`,
			{
				method: 'POST',
				url: this.api.at(`${this.project}/_apis/wit/wiql?${API}`),
				body: { query }
			},
			WiqlSchema
		);
		const items = await this.items(
			found.workItems.map((w) => w.id),
			true
		);
		return sourcedFrom(
			source,
			items.map((i) => ({
				id: String(i.id),
				body: this.body(i),
				open: i.fields[CLOSED_DATE] === undefined,
				at: text(i.fields['System.CreatedDate'])
			}))
		);
	}

	async feature(id: ItemId): Promise<Feature> {
		return this.toFeature(await this.item(workItem(id)));
	}

	// The name the item is assigned to, the signed-in person's as `me` gives it; empty for none.
	private async assigneesOf(item: Item): Promise<string[]> {
		const assigned = IdentityRefSchema.safeParse(item.fields['System.AssignedTo']);
		const me = await this.trust.me();
		const name = !assigned.success
			? null
			: assigned.data.id === me.id
				? me.name
				: (assigned.data.uniqueName ?? assigned.data.displayName ?? null);
		return name === null ? [] : [name];
	}

	// The open work items of the project that carry the Go, of any type and whoever they are assigned to, oldest first: a Feature (of `featureType`) or a Ticket (of any other type), whose parent is named as its Feature only when it is of `featureType`. An item of another type with no parent is a Ticket with no Feature: nothing builds it, so it must be named and not left out. A Sweep (docs/adr/0023), an item above the Features with a `**Repos:**` line, is given as a Feature, as GitHub gives one: it holds Tickets and is none itself.
	async carryingGo(): Promise<GoCarrier[]> {
		const query =
			'SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project' +
			` AND [System.Tags] CONTAINS ${quoted(this.names.go)}` +
			' ORDER BY [System.Id]';
		const found = await this.api.parse(
			`find the work items that carry ${this.names.go}`,
			{
				method: 'POST',
				url: this.api.at(`${this.project}/_apis/wit/wiql?${API}`),
				body: { query }
			},
			WiqlSchema
		);
		const items = await this.items(
			found.workItems.map((w) => w.id),
			true
		);
		const open = items
			.filter((i) => i.fields[CLOSED_DATE] === undefined && this.signalsOf(i).includes('go'))
			.sort((a, b) => a.id - b.id);
		const isFeature = (i: Item) =>
			same(text(i.fields['System.WorkItemType']), this.settings.featureType);
		// a parent of another type, such as the Epic over a story, is no Feature
		const parents = new Set(open.filter((i) => !isFeature(i)).flatMap((i) => linked(i, PARENT)));
		const features = new Set(
			(await this.items([...parents], true)).filter(isFeature).map((i) => i.id)
		);
		const carriers: GoCarrier[] = [];
		for (const item of open) {
			const base = {
				id: String(item.id),
				title: text(item.fields['System.Title']),
				body: this.body(item),
				assignees: await this.assigneesOf(item)
			};
			const owner = linked(item, PARENT).find((p) => features.has(p));
			if (isFeature(item) || (owner === undefined && reposOf(base.body) !== null)) {
				carriers.push({ ...base, kind: 'feature' });
			} else {
				carriers.push({
					...base,
					kind: 'ticket',
					...(owner === undefined ? {} : { feature: String(owner) })
				});
			}
		}
		return carriers;
	}

	// The sign-in name of whoever last added the Go tag, from the work item's updates, by the name `me` gives for the signed-in person; null when no update shows the tag added.
	async goGivenBy(id: ItemId): Promise<string | null> {
		const n = String(workItem(id));
		const go = this.names.go.toLowerCase();
		const has = (tags: string | null | undefined) =>
			(tags ?? '').split(';').some((t) => t.trim().toLowerCase() === go);
		let given: z.infer<typeof UpdatesSchema>['value'][number] | undefined;
		for (let skip = 0; ; skip += UPDATES_PAGE) {
			const got = await this.api.parse(
				`read the updates of work item ${n}`,
				{
					method: 'GET',
					url: this.api.at(
						`${this.project}/_apis/wit/workItems/${n}/updates?$top=${String(UPDATES_PAGE)}&$skip=${String(skip)}&${API}`
					)
				},
				UpdatesSchema
			);
			given =
				got.value.findLast((u) => {
					const tags = u.fields?.['System.Tags'];
					return tags !== undefined && has(tags.newValue) && !has(tags.oldValue);
				}) ?? given;
			if (got.value.length < UPDATES_PAGE) break;
		}
		if (given === undefined) return null;
		const { name } = await this.trust.person(given.revisedBy);
		return name === '' ? null : name;
	}

	async standing(id: ItemId): Promise<Standing> {
		const item = await this.item(workItem(id));
		return {
			assignees: await this.assigneesOf(item),
			signals: this.signalsOf(item),
			...(item.fields[CLOSED_DATE] === undefined ? {} : { closed: true as const })
		};
	}

	// The work item itself when it is of `featureType`, else the item its Hierarchy-Reverse link names; none for an item with neither.
	async featureOf(id: ItemId): Promise<Feature | null> {
		const item = await this.item(workItem(id));
		if (same(text(item.fields['System.WorkItemType']), this.settings.featureType)) {
			return this.toFeature(item);
		}
		const [parent] = linked(item, PARENT);
		return parent === undefined ? null : this.toFeature(await this.item(parent));
	}

	async tickets(featureId: ItemId): Promise<Ticket[]> {
		const order = linked(await this.item(workItem(featureId)), CHILD);
		return this.ticketsOf(order, await this.items(order, true));
	}

	// `children` of an item whose child links are `order`, as Tickets: each with its blockers, in the backlog's order.
	private async ticketsOf(order: readonly number[], children: readonly Item[]): Promise<Ticket[]> {
		const byId = new Map(children.map((c) => [c.id, c]));
		const outside = [
			...new Set(children.flatMap((c) => linked(c, PREDECESSOR)).filter((id) => !byId.has(id)))
		];
		const others = new Map((await this.items(outside, true)).map((i) => [i.id, i]));
		const blockers = (child: Item): Blocker[] =>
			linked(child, PREDECESSOR).flatMap((id) => {
				const found = byId.get(id) ?? others.get(id);
				return found ? [{ id: String(id), open: found.fields[CLOSED_DATE] === undefined }] : [];
			});
		// the backlog's order, and the order of the links where the backlog has none; the API's reply order is not the links'
		const linkOrder = order.flatMap((id) => byId.get(id) ?? []);
		return rankOrder(linkOrder, rankOf).map((child) => ({
			id: String(child.id),
			title: text(child.fields['System.Title']),
			body: this.body(child),
			open: child.fields[CLOSED_DATE] === undefined,
			signals: this.signalsOf(child),
			blockedBy: blockers(child)
		}));
	}

	// Two calls per Feature: its child links, then one batch of the children's closed dates. No blocker lookups.
	async ticketCounts(ids: readonly ItemId[]): Promise<Map<ItemId, TicketCount | null>> {
		const counts = new Map<ItemId, TicketCount | null>();
		for (const id of ids) {
			try {
				const [feature] = await this.items([workItem(id)], true);
				if (feature === undefined) {
					counts.set(id, null);
					continue;
				}
				const children = linked(feature, CHILD);
				const got = children.length === 0 ? [] : await this.items(children, true);
				counts.set(id, {
					total: children.length,
					closed: got.filter((c) => c.fields[CLOSED_DATE] !== undefined).length
				});
			} catch {
				counts.set(id, null);
			}
		}
		return counts;
	}

	async comments(id: ItemId): Promise<Comment[]> {
		const n = String(workItem(id));
		const got = await this.api.parse(
			`read the comments on work item ${n}`,
			{
				method: 'GET',
				url: this.api.at(
					`${this.project}/_apis/wit/workItems/${n}/comments?$top=${String(COMMENTS_PAGE)}&order=asc&${COMMENTS_API}`
				)
			},
			CommentsSchema
		);
		const comments: Comment[] = [];
		const oldestFirst = [...got.comments].sort((a, b) =>
			a.createdDate < b.createdDate ? -1 : a.createdDate > b.createdDate ? 1 : 0
		);
		for (const c of oldestFirst) {
			const { name, trusted } = await this.trust.person(c.createdBy);
			comments.push({
				author: name,
				body: plainText(c.text ?? '', c.format),
				at: c.createdDate,
				trusted
			});
		}
		return comments;
	}

	// The work items the item links to (all but its children, which a Feature has by the dozen) and those its description and comments refer to as `AB#12`, `#12` or a link, each read with its comments: the links first, then the texts, in the order they appear. Only these are read: what they refer to is not followed. A reference Azure DevOps gives no work item for is skipped, and the tries are capped, as anyone may write a thousand references.
	async referenced(id: ItemId, max: number): Promise<ReferencedItem[]> {
		const n = workItem(id);
		const subject = await this.item(n);
		const texts = [this.body(subject), ...(await this.comments(id)).map((c) => c.body)];
		const candidates = [
			...new Set([
				...linksWhere(subject, (rel) => rel !== CHILD),
				...texts.flatMap((t) => referencesIn(t, this.api.organization).map(Number))
			])
		]
			.filter((ref) => ref !== n)
			.slice(0, max * REFERENCE_TRIES);
		if (candidates.length === 0) return [];
		const found: ReferencedItem[] = [];
		// one read for all of them, kept in the order they were referred to: an item Azure DevOps cannot show is left out, and the next takes its place
		const read = new Map((await this.items(candidates, true)).map((i) => [i.id, i]));
		for (const item of candidates.flatMap((ref) => read.get(ref) ?? [])) {
			if (found.length >= max) break;
			try {
				found.push({
					id: String(item.id),
					title: text(item.fields['System.Title']),
					body: this.body(item),
					comments: await this.comments(String(item.id))
				});
			} catch {
				// one whose comments cannot be read is left out too
			}
		}
		return found;
	}

	trusts(person: string): Promise<boolean> {
		return this.trust.trusts(person);
	}

	// Tags are one field, so a change writes the whole list back.
	private async setTags(id: ItemId, change: (tags: string[]) => string[] | null): Promise<void> {
		const n = String(workItem(id));
		const tags = change(tagsOf(await this.item(workItem(id))));
		if (tags === null) return;
		await this.api.call(`tag work item ${n}`, {
			method: 'PATCH',
			url: this.api.at(`${this.project}/_apis/wit/workitems/${n}?${API}`),
			body: [{ op: 'add', path: '/fields/System.Tags', value: tags.join('; ') }],
			contentType: 'application/json-patch+json'
		});
	}

	addSignal(id: ItemId, signal: Signal): Promise<void> {
		const tag = this.names[signal];
		return this.setTags(id, (tags) => (tags.some((t) => same(t, tag)) ? null : [...tags, tag]));
	}

	// The Nightjar mark as a tag, which appears on first use; a work item that already has it is left as it is.
	addMark(id: ItemId): Promise<void> {
		return this.setTags(id, (tags) =>
			tags.some((t) => same(t, this.mark)) ? null : [...tags, this.mark]
		);
	}

	removeSignal(id: ItemId, signal: Signal): Promise<void> {
		const tag = this.names[signal];
		return this.setTags(id, (tags) =>
			tags.some((t) => same(t, tag)) ? tags.filter((t) => !same(t, tag)) : null
		);
	}

	// A work item has one assignee, so `person` takes the place of anyone before.
	async assign(id: ItemId, person: string): Promise<void> {
		const n = String(workItem(id));
		await this.api.call(`assign work item ${n} to ${person}`, {
			method: 'PATCH',
			url: this.api.at(`${this.project}/_apis/wit/workitems/${n}?${API}`),
			body: [{ op: 'add', path: '/fields/System.AssignedTo', value: person }],
			contentType: 'application/json-patch+json'
		});
	}

	// Azure DevOps has no address for one comment, so the work item's is what it gives.
	async comment(id: ItemId, body: string): Promise<string> {
		const n = String(workItem(id));
		await this.api.call(`comment on work item ${n}`, {
			method: 'POST',
			url: this.api.at(
				`${this.project}/_apis/wit/workItems/${n}/comments?format=markdown&${COMMENTS_API}`
			),
			// a work item's comment has no documented fold: a Hand-back comment's Details come last, and an Exploration's write-up stands under its heading
			body: { text: unfoldedWriteUp(unfoldedDetails(body)) }
		});
		return this.api.at(`${this.project}/_workitems/edit/${n}`);
	}

	// The note is found among the first page of comments, as `comments` reads them, by the signed-in person's identity id; an edit goes through the comment update call.
	async statusNote(id: ItemId, note: string): Promise<void> {
		// a work item's comment folds nothing
		const body = unfoldedEarlier(note);
		const n = String(workItem(id));
		const got = await this.api.parse(
			`read the comments on work item ${n}`,
			{
				method: 'GET',
				url: this.api.at(
					`${this.project}/_apis/wit/workItems/${n}/comments?$top=${String(COMMENTS_PAGE)}&order=asc&${COMMENTS_API}`
				)
			},
			CommentsSchema
		);
		const me = await this.trust.me();
		const found = statusNoteOf(
			// a comment Azure DevOps gives no id cannot be edited, so it is no note
			got.comments.flatMap((c) =>
				typeof c.id === 'number'
					? [
							{
								id: c.id,
								author: c.createdBy?.id === me.id ? me.name : '',
								body: plainText(c.text ?? '', c.format)
							}
						]
					: []
			),
			me.name
		);
		if (found === undefined) {
			await this.comment(id, body);
			return;
		}
		await this.api.call(`edit the Status note on work item ${n}`, {
			method: 'PATCH',
			url: this.api.at(
				`${this.project}/_apis/wit/workItems/${n}/comments/${String(found.id)}?format=markdown&${COMMENTS_API}`
			),
			body: { text: body }
		});
	}

	// Moves the work item to the first state of its own type that Azure DevOps files under Completed, as Closed on Agile and Done on Scrum; Azure DevOps then stamps its Closed Date. One already closed is left as it is, so a person's Removed stays so. Never Removed, which rules an item out.
	async closeFeature(id: ItemId): Promise<void> {
		const n = String(workItem(id));
		const item = await this.item(Number(n));
		if (item.fields[CLOSED_DATE] !== undefined) return;
		const type = text(item.fields['System.WorkItemType']);
		const { value } = await this.api.parse(
			`read the states of ${type}`,
			{
				method: 'GET',
				url: this.api.at(
					`${this.project}/_apis/wit/workitemtypes/${encodeURIComponent(type)}/states?${API}`
				)
			},
			StatesSchema
		);
		const completed = value.find((s) => s.category === 'Completed');
		if (completed === undefined) {
			throw new AzureDevOpsFailure(
				`The work item type ${type} has no completed state, so work item ${n} is left open.`
			);
		}
		await this.api.call(`set work item ${n} to ${completed.name}`, {
			method: 'PATCH',
			url: this.api.at(`${this.project}/_apis/wit/workitems/${n}?${API}`),
			body: [{ op: 'add', path: '/fields/System.State', value: completed.name }],
			contentType: 'application/json-patch+json'
		});
	}

	// The title and description only, written as Markdown as `create` writes them; the state, the tags and the assignee stay as they are.
	async rewriteFeature(id: ItemId, { title, body }: ItemText): Promise<void> {
		const n = String(workItem(id));
		await this.api.call(`rewrite work item ${n}`, {
			method: 'PATCH',
			url: this.api.at(`${this.project}/_apis/wit/workitems/${n}?${API}`),
			body: [
				{ op: 'add', path: '/fields/System.Title', value: title },
				{ op: 'add', path: '/fields/System.Description', value: body },
				{ op: 'add', path: '/multilineFieldsFormat/System.Description', value: 'Markdown' }
			],
			contentType: 'application/json-patch+json'
		});
	}

	reference(id: ItemId): TicketReference {
		return { id, text: `AB#${String(workItem(id))}` };
	}

	// A work item of `type` whose Description is Markdown, so a Ticket's lines read back as written.
	private async create(type: string, item: ItemText, links: readonly unknown[]): Promise<ItemId> {
		const made = await this.api.parse(
			`make the ${type} ${item.title}`,
			{
				method: 'POST',
				url: this.api.at(`${this.project}/_apis/wit/workitems/$${encodeURIComponent(type)}?${API}`),
				body: [
					{ op: 'add', path: '/fields/System.Title', value: item.title },
					{ op: 'add', path: '/fields/System.Description', value: item.body },
					{ op: 'add', path: '/multilineFieldsFormat/System.Description', value: 'Markdown' },
					...links.map((value) => ({ op: 'add', path: '/relations/-', value }))
				],
				contentType: 'application/json-patch+json'
			},
			ItemSchema
		);
		return String(made.id);
	}

	private link(rel: string, id: ItemId) {
		return { rel, url: this.api.at(`_apis/wit/workItems/${String(workItem(id))}`) };
	}

	createFeature(feature: ItemText): Promise<ItemId> {
		return this.create(this.settings.featureType, feature, []);
	}

	createTicket(featureId: ItemId, ticket: ItemText): Promise<ItemId> {
		const type = this.settings.ticketType;
		if (type === undefined) {
			return Promise.reject(
				new AzureDevOpsFailure('Name the work item type of a Ticket as tracker.ticketType.')
			);
		}
		return this.create(type, ticket, [this.link(PARENT, featureId)]);
	}

	async block(id: ItemId, blocker: ItemId): Promise<void> {
		const n = String(workItem(id));
		await this.api.call(`link work item ${n} after ${blocker}`, {
			method: 'PATCH',
			url: this.api.at(`${this.project}/_apis/wit/workitems/${n}?${API}`),
			body: [{ op: 'add', path: '/relations/-', value: this.link(PREDECESSOR, blocker) }],
			contentType: 'application/json-patch+json'
		});
	}

	createFeatureUnder(sweep: ItemId, feature: ItemText): Promise<ItemId> {
		return this.create(this.settings.featureType, feature, [this.link(PARENT, sweep)]);
	}

	// The work item types one level above `featureType` on the project's backlog: the next level up from the one that holds it. Empty when no level holds `featureType`; a string when it is on the top level.
	private async sweepTypes(): Promise<string[] | string> {
		const config = await this.api.parse(
			`read the backlog levels of ${this.settings.project}`,
			{ method: 'GET', url: this.api.at(`${this.project}/_apis/work/backlogconfiguration?${API}`) },
			BacklogConfigurationSchema
		);
		const levels = [...config.portfolioBacklogs, config.requirementBacklog, config.taskBacklog];
		const own = levels.find((l) =>
			l.workItemTypes.some((t) => same(t.name, this.settings.featureType))
		);
		if (own === undefined) {
			return `${this.settings.featureType}, the work item type of a Feature, is on no level of the backlog of ${this.settings.project}, so Nightjar cannot tell which type is one level above it.`;
		}
		const above = levels.filter((l) => l.rank > own.rank).sort((a, b) => a.rank - b.rank)[0];
		if (above === undefined) {
			return `${this.settings.featureType}, the work item type of a Feature, is the top level of the backlog of ${this.settings.project}, so no type is one level above it for a Sweep.`;
		}
		return above.workItemTypes.map((t) => t.name);
	}

	// The open Sweeps (docs/adr/0023), oldest first: WIQL finds the open items of the type one level above `featureType` whose description holds `Repos`, and the `**Repos:**` line itself is read from each.
	async sweeps(): Promise<ItemId[]> {
		const types = await this.sweepTypes();
		if (typeof types === 'string') return [];
		const ids: number[] = [];
		// the WIQL here joins its clauses by AND only, so each type is asked for alone
		for (const type of types) {
			const query =
				'SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project' +
				` AND [System.WorkItemType] = ${quoted(type)}` +
				` AND [System.Description] CONTAINS ${quoted('Repos')}` +
				' ORDER BY [System.Id]';
			const found = await this.api.parse(
				`find the ${type} items that are Sweeps`,
				{
					method: 'POST',
					url: this.api.at(`${this.project}/_apis/wit/wiql?${API}`),
					body: { query }
				},
				WiqlSchema
			);
			ids.push(...found.workItems.map((w) => w.id));
		}
		const items = await this.items(ids, true);
		return items
			.filter((i) => i.fields[CLOSED_DATE] === undefined && reposOf(this.body(i)) !== null)
			.sort((a, b) => a.id - b.id)
			.map((i) => String(i.id));
	}

	// A Sweep is an item of the type one level above `featureType` (docs/adr/0023); its children of `featureType` are its Features and the others its Tickets.
	async sweep(id: ItemId): Promise<Sweep | string> {
		const item = await this.item(workItem(id));
		const type = text(item.fields['System.WorkItemType']);
		const types = await this.sweepTypes();
		if (typeof types === 'string') return types;
		if (!types.some((t) => same(t, type))) {
			return `${this.reference(id).text} is a ${type}; a Sweep is an item of type ${types.join(' or ')}, one level above ${this.settings.featureType}, the type of a Feature.`;
		}
		const order = linked(item, CHILD);
		const children = await this.items(order, true);
		const isFeature = (c: Item) =>
			same(text(c.fields['System.WorkItemType']), this.settings.featureType);
		return {
			id,
			title: text(item.fields['System.Title']),
			body: this.body(item),
			tickets: await this.ticketsOf(
				order,
				children.filter((c) => !isFeature(c))
			),
			features: children.filter(isFeature).map((c) => this.toFeature(c))
		};
	}
}
