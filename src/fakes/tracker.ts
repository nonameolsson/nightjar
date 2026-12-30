// A Tracker kept in memory, for the build loop's specs and for anyone testing against the seam.
import { DiePoint } from './die.js';
import { isTicketUnder, repoOf, reposOf } from '../repo-line.js';
import { featureSignals, type Signal } from '../signals.js';
import type {
	ClosedAs,
	Comment,
	Feature,
	FeatureWriter,
	GoCarrier,
	ItemId,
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
	TicketReference,
	Tracker
} from '../tracker.js';
import {
	isStatusNote,
	oldestFirst,
	sourcedFrom,
	statusNoteOf,
	waitingFrom,
	type SourcedFeature,
	type WaitingExploration,
	type WaitingFeature
} from '../tracker.js';

// An issue or work item as `FakeTracker` holds it.
export interface FakeItem {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	readonly open: boolean;
	readonly assignees: readonly string[];
	readonly signals: readonly Signal[];
	// its Tickets, in its own order; an item with none is no Feature
	readonly children: readonly ItemId[];
	readonly blockedBy: readonly ItemId[];
	readonly comments: readonly Comment[];
	// when it was made, as an ISO date; left out, the order it was added in says
	readonly at?: string;
	// when it was last changed, as an ISO date; each change through the fake stamps it a minute after the change before
	readonly updated?: string;
	// who made it; left out, the signed-in person
	readonly author?: string;
	// its labels that are no Signal; the names of its Signals are not among them
	readonly labels?: readonly string[];
	readonly milestone?: string;
}

// The writes a run can be made to die at, by the method that makes each.
export type TrackerWrite = 'statusNote' | 'comment' | 'addSignal' | 'removeSignal' | 'closeItem';

// An item to add to a `FakeTracker`: its id and title, and any of the rest; what is left out takes a default.
export type NewItem = Pick<FakeItem, 'id' | 'title'> & Partial<FakeItem>;

// A Tracker held in memory, which meets the Tracker contract: for a spec or a harness that needs one without a network. `add` puts an item in it.
export class FakeTracker implements Tracker, FeatureWriter, SweepMaker {
	readonly loneIssues = true;
	readonly items = new Map<ItemId, FakeItem>();
	// the write a run dies at, as one killed before the write lands
	readonly dies = new DiePoint<TrackerWrite>();
	// the people it trusts besides the signed-in person
	private readonly trustedPeople = new Set<string>();
	private changes = 0;

	constructor(
		// the signed-in person, whose comments are trusted
		readonly person = 'ann',
		private readonly now: () => Date = () => new Date(),
		// what the ids it makes start with, such as PROJ- for keys as Jira spells them
		private readonly prefix = ''
	) {}

	add(item: NewItem): this {
		this.items.set(item.id, {
			body: `The body of ${item.title}.\n\n### Acceptance criteria\n\n- [ ] it works`,
			open: true,
			assignees: [],
			signals: [],
			children: [],
			blockedBy: [],
			comments: [],
			updated: this.stamp(),
			...item
		});
		return this;
	}

	// a time one minute after the change before, so the order of changes is the order of times however `now` is set
	private stamp(): string {
		this.changes += 1;
		return new Date(Date.UTC(2026, 9, 30, 10, this.changes)).toISOString();
	}

	// keeps the item as changed, stamped as the latest change
	private put(item: FakeItem): void {
		this.items.set(item.id, { ...item, updated: this.stamp() });
	}

	// A comment by anyone, trusted or not.
	say(id: ItemId, comment: Omit<Comment, 'at'> & Partial<Pick<Comment, 'at'>>): this {
		const item = this.get(id);
		const at = comment.at ?? this.now().toISOString();
		this.put({ ...item, comments: [...item.comments, { ...comment, at }] });
		return this;
	}

	// People it trusts, as write access does on GitHub.
	trust(...people: readonly string[]): this {
		for (const person of people) this.trustedPeople.add(person);
		return this;
	}

	// the login that put the Go on each item, for an item given the Go after it was added
	private readonly goGivers = new Map<ItemId, string>();

	// A person, `login`, gives the item the Go, as `goGivenBy` tells; one added with the Go already on has no giver.
	giveGo(id: ItemId, login: string): this {
		const item = this.get(id);
		this.goGivers.set(id, login);
		if (!item.signals.includes('go')) this.put({ ...item, signals: [...item.signals, 'go'] });
		return this;
	}

	goGivenBy = (id: ItemId): Promise<string | null> => {
		this.get(id);
		return Promise.resolve(this.goGivers.get(id) ?? null);
	};

	close(id: ItemId): this {
		this.put({ ...this.get(id), open: false });
		return this;
	}

	signalsOf = (id: ItemId): readonly Signal[] => this.get(id).signals;

	// the comments posted on the item, which notify a person; its Status note, which is edited in place, is `note`
	said = (id: ItemId): string[] =>
		this.get(id)
			.comments.filter((c) => !(c.author === this.person && isStatusNote(c.body)))
			.map((c) => c.body);

	private get(id: ItemId): FakeItem {
		const item = this.items.get(id);
		if (item === undefined) throw new Error(`the fake Tracker has no item #${id}`);
		return item;
	}

	me = () => Promise.resolve(this.person);

	// the person a Nightjar App acts for, once `actFor` named one; `person` is then the App's bot (docs/adr/0051)
	owner?: string;

	// From now on the signed-in `person` is a Nightjar App's bot acting for `owner`, whose Status notes from before the App are still the Features'.
	actFor(owner: string): this {
		this.owner = owner;
		return this;
	}

	// the item that has this one as a Ticket
	private parentOf(id: ItemId): ItemId | undefined {
		return [...this.items.values()].find((i) => i.children.includes(id))?.id;
	}

	// an item with no Tickets and no parent is a lone issue
	private isLone(item: FakeItem): boolean {
		return item.children.length === 0 && this.parentOf(item.id) === undefined;
	}

	private asFeature(item: FakeItem): Feature {
		const { id, title, body } = item;
		return this.isLone(item) ? { id, title, body, lone: true } : { id, title, body };
	}

	assignedFeatures = (person: string): Promise<Feature[]> =>
		Promise.resolve(
			[...this.items.values()]
				.filter(
					(i) =>
						i.open &&
						(i.children.length > 0 || this.isLone(i)) &&
						i.assignees.includes(person) &&
						i.signals.includes('go')
				)
				// the fake counts a lower id as older, PROJ-2 before PROJ-10
				.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
				.map((i) => this.asFeature(i))
		);

	waitingOn = (person: string): Promise<WaitingFeature[]> =>
		waitingFrom((signal) =>
			Promise.resolve(
				[...this.items.values()]
					.filter(
						(i) =>
							i.open &&
							(i.children.length > 0 || this.isLone(i)) &&
							i.assignees.includes(person) &&
							i.signals.includes(signal)
					)
					.map((i) => this.asFeature(i))
			)
		);

	// every open item with the Go, whoever it is assigned to, oldest first
	carryingGo = (): Promise<GoCarrier[]> =>
		Promise.resolve(
			[...this.items.values()]
				.filter((i) => i.open && i.signals.includes('go'))
				.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
				.map((i): GoCarrier => {
					const base = { id: i.id, title: i.title, body: i.body, assignees: [...i.assignees] };
					if (i.children.length > 0) return { ...base, kind: 'feature' };
					const parent = this.parentOf(i.id);
					return parent === undefined
						? { ...base, kind: 'lone' }
						: { ...base, kind: 'ticket', feature: parent };
				})
		);

	// each item is taken as made a minute after the one added before it, unless it says when
	featuresFrom = (source: string): Promise<SourcedFeature[]> =>
		Promise.resolve(
			sourcedFrom(
				source,
				[...this.items.values()].map((item, i) => ({
					id: item.id,
					body: item.body,
					open: item.open,
					at: item.at ?? new Date(Date.UTC(2026, 9, 30, 8, i + 1)).toISOString()
				}))
			)
		);

	// each item is taken as made a minute after the one added before it, unless it says when
	explorations = (person: string): Promise<WaitingExploration[]> =>
		Promise.resolve(
			oldestFirst(
				[...this.items.values()]
					.map((item, i) => ({ item, i }))
					.filter(
						({ item }) =>
							item.open &&
							item.assignees.includes(person) &&
							item.signals.includes('explore') &&
							!item.signals.includes('working')
					)
					.map(({ item, i }) => ({
						id: item.id,
						title: item.title,
						createdAt: item.at ?? new Date(Date.UTC(2026, 9, 30, 8, i + 1)).toISOString()
					}))
			)
		);

	// each item is taken as made a minute after the one added before it, unless it says when; its labels are its own and no Signal's name, as the fake has none
	openItems = async (): Promise<OpenItem[]> => {
		const found: OpenItem[] = [];
		for (const [i, item] of [...this.items.values()].entries()) {
			if (!item.open) continue;
			const author = item.author ?? this.person;
			const createdAt = item.at ?? new Date(Date.UTC(2026, 9, 30, 8, i + 1)).toISOString();
			found.push({
				id: item.id,
				title: item.title,
				body: item.body,
				author,
				trusted: await this.trusts(author),
				comments: [...item.comments],
				labels: [...(item.labels ?? [])],
				signals: [...item.signals],
				milestone: item.milestone ?? null,
				parent: this.parentOf(item.id) ?? null,
				children: item.children.length,
				blockedBy: item.blockedBy.map((b) => ({ id: b, open: this.items.get(b)?.open ?? true })),
				createdAt,
				updatedAt: item.updated ?? createdAt
			});
		}
		return oldestFirst(found);
	};

	ticketCounts = (ids: readonly ItemId[]): Promise<Map<ItemId, TicketCount | null>> =>
		Promise.resolve(
			new Map(
				ids.map((id) => {
					const item = this.items.get(id);
					if (item === undefined) return [id, null];
					if (this.isLone(item)) return [id, { total: 1, closed: 0 }];
					const closed = item.children.filter((c) => this.items.get(c)?.open === false).length;
					return [id, { total: item.children.length, closed }];
				})
			)
		);

	// absent until `answerMany` puts it there, so a reader that can do without it is read both ways
	readMany?: (ids: readonly ItemId[], ask: ManyAsk) => Promise<Map<ItemId, ManyRead>>;

	// From now on it has `readMany`, each part what the read of it alone gives; an item it does not hold is left out.
	answerMany(): this {
		this.readMany = async (ids, ask) => {
			const found = new Map<ItemId, ManyRead>();
			for (const id of ids) {
				const item = this.items.get(id);
				if (item === undefined) continue;
				const open = item.children
					.map((c) => this.get(c))
					.filter(
						(c) => c.open && isTicketUnder({ body: c.body, children: c.children.length }, item.body)
					);
				found.set(id, {
					feature: await this.feature(id),
					standing: await this.standing(id),
					...(ask.comments === true ? { comments: await this.comments(id) } : {}),
					...(ask.tickets === true ? { tickets: await this.tickets(id) } : {}),
					...(ask.featureOf === true ? { featureOf: (await this.featureOf(id))?.id ?? null } : {}),
					...(ask.state === true
						? {
								state: {
									updatedAt: item.updated ?? '',
									labels: [...(item.labels ?? [])],
									milestone: item.milestone ?? null,
									tickets: open.map((t) => ({ id: t.id, updatedAt: t.updated ?? '' }))
								}
							}
						: {})
				});
			}
			return found;
		};
		return this;
	}

	// a Ticket of another item is no Feature, so it is on no Shelf
	shelf = (person: string, max: number): Promise<Shelf> => {
		const shelved = [...this.items.values()]
			.filter(
				(i) =>
					i.open &&
					this.parentOf(i.id) === undefined &&
					i.assignees.includes(person) &&
					featureSignals(i.signals).length === 0
			)
			.map((i) => ({ item: i, updated: i.updated ?? '' }))
			.sort(
				(a, b) =>
					b.updated.localeCompare(a.updated) ||
					b.item.id.localeCompare(a.item.id, 'en', { numeric: true })
			);
		return Promise.resolve({
			features: shelved.slice(0, max).map(({ item, updated }) => ({
				...this.asFeature(item),
				hasTickets: item.children.length > 0,
				updated
			})),
			total: shelved.length
		});
	};

	feature = (id: ItemId): Promise<Feature> => Promise.resolve(this.asFeature(this.get(id)));

	standing = (id: ItemId): Promise<Standing> => {
		const { assignees, signals, children, open } = this.get(id);
		const parent = children.length === 0 ? this.parentOf(id) : undefined;
		return Promise.resolve({
			assignees,
			signals,
			...(parent === undefined ? {} : { parent }),
			...(open ? {} : { closed: true as const })
		});
	};

	// the item itself when it has Tickets, else the item that has it as a Ticket, else none
	featureOf = (id: ItemId): Promise<Feature | null> => {
		const item = this.get(id);
		if (item.children.length > 0) return Promise.resolve(this.asFeature(item));
		const parent = this.parentOf(id);
		return Promise.resolve(parent === undefined ? null : this.asFeature(this.get(parent)));
	};

	private asTicket(t: FakeItem, signals: readonly Signal[]): Ticket {
		return {
			id: t.id,
			title: t.title,
			body: t.body,
			open: t.open,
			signals,
			blockedBy: t.blockedBy.map((b) => ({ id: b, open: this.items.get(b)?.open ?? true }))
		};
	}

	tickets = (featureId: ItemId): Promise<Ticket[]> => {
		const feature = this.get(featureId);
		// a lone issue is its own Ticket, ready by being given the Go
		if (this.isLone(feature)) {
			const { signals } = feature;
			return Promise.resolve([
				this.asTicket(feature, signals.includes('ready') ? signals : [...signals, 'ready'])
			]);
		}
		return Promise.resolve(
			feature.children.map((child) => {
				const t = this.get(child);
				return this.asTicket(t, t.signals);
			})
		);
	};

	// A child of a Sweep is a Feature when it has Tickets of its own or a `**Repo:**` line, else a Ticket every repo gets.
	private isFeatureUnder(child: FakeItem): boolean {
		return child.children.length > 0 || repoOf(child.body) !== null;
	}

	// the open items with a `**Repos:**` line, oldest first
	sweeps = (): Promise<ItemId[]> =>
		Promise.resolve(
			[...this.items.values()]
				.filter((i) => i.open && reposOf(i.body) !== null)
				.map((i) => i.id)
				.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
		);

	sweep = (id: ItemId): Promise<Sweep | string> => {
		const item = this.get(id);
		const kids = item.children.map((c) => this.get(c));
		return Promise.resolve({
			id,
			title: item.title,
			body: item.body,
			tickets: kids.filter((k) => !this.isFeatureUnder(k)).map((k) => this.asTicket(k, k.signals)),
			features: kids
				.filter((k) => this.isFeatureUnder(k))
				.map(({ id: own, title, body }) => ({ id: own, title, body }))
		});
	};

	createFeatureUnder = async (sweep: ItemId, feature: ItemText): Promise<ItemId> => {
		const parent = this.get(sweep);
		const id = await this.createFeature(feature);
		this.put({ ...parent, children: [...parent.children, id] });
		return id;
	};

	comments = (id: ItemId): Promise<Comment[]> => Promise.resolve([...this.get(id).comments]);

	addSignal = (id: ItemId, signal: Signal): Promise<void> => {
		const dead = this.dies.reached('addSignal');
		if (dead !== null) return dead;
		const item = this.get(id);
		if (!item.signals.includes(signal)) {
			this.put({ ...item, signals: [...item.signals, signal] });
			if (signal === 'go') this.goGivers.set(id, this.person);
		}
		return Promise.resolve();
	};

	removeSignal = (id: ItemId, signal: Signal): Promise<void> => {
		const dead = this.dies.reached('removeSignal');
		if (dead !== null) return dead;
		const item = this.get(id);
		if (item.signals.includes(signal)) {
			this.put({ ...item, signals: item.signals.filter((s) => s !== signal) });
			if (signal === 'go') this.goGivers.delete(id);
		}
		return Promise.resolve();
	};

	// the items that carry the Nightjar mark; adding it twice is no fault
	readonly marked = new Set<ItemId>();

	addMark = (id: ItemId): Promise<void> => {
		this.get(id);
		this.marked.add(id);
		return Promise.resolve();
	};

	// each Standing written to an item's own status, in the order written
	readonly mirrored: { readonly id: ItemId; readonly standing: MirroredStanding }[] = [];

	mirrorStanding = (id: ItemId, standing: MirroredStanding): Promise<void> => {
		this.get(id);
		this.mirrored.push({ id, standing });
		return Promise.resolve();
	};

	// answers with an address for the comment, as GitHub does
	comment = (id: ItemId, body: string): Promise<string> =>
		this.dies.reached('comment') ?? Promise.resolve(this.post(id, body));

	private post(id: ItemId, body: string): string {
		this.say(id, { author: this.person, body, trusted: true });
		const n = String(this.get(id).comments.length);
		return `https://tracker.example/o/app/${id}#comment-${n}`;
	}

	// edits the signed-in person's Status note in place, keeping when it was made; makes it when there is none
	statusNote = (id: ItemId, body: string): Promise<void> => {
		const dead = this.dies.reached('statusNote');
		if (dead !== null) return dead;
		const item = this.get(id);
		const at = item.comments.findIndex((c) => c.author === this.person && isStatusNote(c.body));
		const found = item.comments[at];
		if (found === undefined) {
			this.post(id, body);
			return Promise.resolve();
		}
		const comments = item.comments.with(at, { ...found, body });
		this.put({ ...item, comments });
		return Promise.resolve();
	};

	// closes the Feature as done; one already closed stays so, as on a real Tracker
	closeFeature = (id: ItemId): Promise<void> => {
		if (this.get(id).open) this.close(id);
		return Promise.resolve();
	};

	// how `closeItem` closed each item it closed
	readonly closedAs = new Map<ItemId, ClosedAs>();

	// closes any item as `as`; one already closed stays as it was
	closeItem = (id: ItemId, as: ClosedAs): Promise<void> => {
		const dead = this.dies.reached('closeItem');
		if (dead !== null) return dead;
		if (this.get(id).open) {
			this.close(id);
			this.closedAs.set(id, as);
		}
		return Promise.resolve();
	};

	// rewrites the title and body in place, and nothing else
	rewriteFeature = (id: ItemId, { title, body }: ItemText): Promise<void> => {
		this.put({ ...this.get(id), title, body });
		return Promise.resolve();
	};

	// the Feature's Status note as it reads now, if it has one
	note = (id: ItemId): string | undefined =>
		statusNoteOf(this.get(id).comments, this.person, this.owner)?.body;

	reference = (id: ItemId): TicketReference => ({ id, text: `#${id}` });

	assign = (id: ItemId, person: string): Promise<void> => {
		const item = this.get(id);
		if (!item.assignees.includes(person)) {
			this.put({ ...item, assignees: [...item.assignees, person] });
		}
		return Promise.resolve();
	};

	// the items named as `#<id>` in the body, then in the comments oldest first, each once, never the item itself; a `#` that names no item is skipped
	referenced = (id: ItemId, max: number): Promise<ReferencedItem[]> => {
		const item = this.get(id);
		const texts = [item.body, ...item.comments.map((c) => c.body)];
		const named = texts.flatMap((text) => [...text.matchAll(/#([\w-]+)/g)].map((m) => m[1] ?? ''));
		const found: ReferencedItem[] = [];
		for (const ref of new Set(named)) {
			const other = this.items.get(ref);
			if (other === undefined || ref === id) continue;
			if (found.length >= max) break;
			const { title, body, comments } = other;
			found.push({ id: ref, title, body, comments: [...comments] });
		}
		return Promise.resolve(found);
	};

	trusts = (person: string): Promise<boolean> =>
		Promise.resolve(person === this.person || this.trustedPeople.has(person));

	createFeature = ({ title, body }: ItemText): Promise<ItemId> => {
		let n = this.items.size + 1;
		while (this.items.has(`${this.prefix}${String(n)}`)) n += 1;
		const id = `${this.prefix}${String(n)}`;
		this.add({ id, title, body, at: this.now().toISOString() });
		return Promise.resolve(id);
	};

	createTicket = async (featureId: ItemId, ticket: ItemText): Promise<ItemId> => {
		const feature = this.get(featureId);
		const id = await this.createFeature(ticket);
		this.put({ ...feature, children: [...feature.children, id] });
		return id;
	};

	block = (id: ItemId, blocker: ItemId): Promise<void> => {
		const item = this.get(id);
		this.get(blocker);
		if (!item.blockedBy.includes(blocker)) {
			this.put({ ...item, blockedBy: [...item.blockedBy, blocker] });
		}
		return Promise.resolve();
	};
}
