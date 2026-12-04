// `npm run ui:dev -- long-session`: two Sessions' Transcripts written as Claude Code streams them (`--output-format stream-json`), noisy as a real one is: a system line first, one assistant line per content block, many Tool calls between two sentences, results that fail (one with no content), long unbroken paths, a long MCP tool name, right-to-left text, emoji, and a stretch of a few hundred calls.

// one Tool call and what came back; `error` is a result Claude Code marks `is_error`
export interface Call {
	readonly name: string;
	readonly input: Readonly<Record<string, unknown>>;
	readonly result: string | readonly { readonly type: 'text'; readonly text: string }[];
	readonly error?: true;
}
// what the Coding agent said, then the calls it made before it next said something, `parallel` of them in each turn (one when unset)
export interface Passage {
	readonly say: string;
	readonly calls: readonly Call[];
	readonly parallel?: number;
}

const MODEL = 'claude-opus-5-5';

// The stream-json lines of a Session: `ended` false leaves its last call without a result and writes no result line, as a Session still running does.
export function streamJson(session: string, passages: readonly Passage[], ended: boolean): string {
	let n = 0;
	let turn = 0;
	const lines: unknown[] = [
		{
			type: 'system',
			subtype: 'init',
			cwd: `/home/dev/.factory/worktrees/${session}`,
			session_id: session,
			tools: ['Bash', 'Edit', 'Glob', 'Grep', 'Read', 'Write', 'TodoWrite'],
			model: MODEL,
			permissionMode: 'default'
		}
	];
	const assistant = (block: unknown) => {
		lines.push({
			type: 'assistant',
			message: {
				id: `msg_01${String(turn).padStart(6, '0')}`,
				type: 'message',
				role: 'assistant',
				model: MODEL,
				content: [block],
				stop_reason: null,
				usage: { input_tokens: 4, output_tokens: 120, cache_read_input_tokens: 48_211 }
			},
			parent_tool_use_id: null,
			session_id: session
		});
	};
	passages.forEach((passage, m) => {
		turn += 1;
		assistant({ type: 'text', text: passage.say });
		const width = passage.parallel ?? 1;
		for (let at = 0; at < passage.calls.length; at += width) {
			const batch = passage.calls.slice(at, at + width);
			const ids = batch.map(() => `toolu_01${String((n += 1)).padStart(8, '0')}`);
			batch.forEach((c, i) => {
				assistant({ type: 'tool_use', id: ids[i], name: c.name, input: c.input });
			});
			const last = m === passages.length - 1 && at + width >= passage.calls.length;
			batch.forEach((c, i) => {
				// the running Session's last call is still out
				if (!ended && last && i === batch.length - 1) return;
				lines.push({
					type: 'user',
					message: {
						role: 'user',
						content: [
							{
								tool_use_id: ids[i],
								type: 'tool_result',
								content: c.result,
								...(c.error === true ? { is_error: true } : {})
							}
						]
					},
					parent_tool_use_id: null,
					session_id: session
				});
			});
			turn += 1;
		}
	});
	if (ended) {
		lines.push({
			type: 'result',
			subtype: 'success',
			is_error: false,
			duration_ms: 1_834_220,
			num_turns: turn,
			result: passages.at(-1)?.say ?? '',
			session_id: session,
			total_cost_usd: 4.82
		});
	}
	return lines.map((l) => JSON.stringify(l)).join('\n');
}

// a path as deep as a monorepo's, one word with no break in it
const DEEP =
	'packages/web-client/src/features/saved-views/components/ViewSharingDialog/__tests__/ViewSharingDialog.accessibility.integration.spec.tsx';
const WORKTREE = '/home/dev/.factory/worktrees/272-custom-views-with-sharing-and-permissions';
const MCP =
	'mcp__plugin_design-system-tokens_design_tokens__resolve_semantic_color_token_for_theme_variant';

const read = (path: string, lines = 40): Call => ({
	name: 'Read',
	input: { file_path: `${WORKTREE}/${path}` },
	result: Array.from(
		{ length: lines },
		(_, i) =>
			`${String(i + 1).padStart(6)}\t${i % 7 === 0 ? '' : `\tconst line${String(i)} = ${String(i * 3)};`}`
	).join('\n')
});
const grep = (pattern: string, hits: readonly string[]): Call => ({
	name: 'Grep',
	input: { pattern, path: WORKTREE, output_mode: 'files_with_matches' },
	result:
		hits.length === 0 ? 'No files found' : `Found ${String(hits.length)} files\n${hits.join('\n')}`
});
const glob = (pattern: string, hits: readonly string[]): Call => ({
	name: 'Glob',
	input: { pattern },
	result: hits.join('\n')
});
const edit = (path: string, from: string, to: string, error?: true): Call => ({
	name: 'Edit',
	input: { file_path: `${WORKTREE}/${path}`, old_string: from, new_string: to },
	result:
		error === true
			? `<tool_use_error>String to replace not found in file.\nString: ${from}</tool_use_error>`
			: `The file ${WORKTREE}/${path} has been updated. Here's the result of running \`cat -n\` on a snippet of the edited file:\n    41\t${to}`,
	...(error === true ? { error } : {})
});
const bash = (command: string, output: string, error?: true): Call => ({
	name: 'Bash',
	input: { command, description: command.split(' ').slice(0, 3).join(' ') },
	result: output,
	...(error === true ? { error } : {})
});

const VIEWS = [
	'ViewList',
	'ViewRow',
	'ViewSharingDialog',
	'ViewOwnerBadge',
	'ViewFilterChips',
	'ViewEmptyState',
	'ViewRenameField',
	'ViewDeleteConfirm'
];
const failingTests = [
	' RUN  v3.2.4 /home/dev/app',
	'',
	...Array.from(
		{ length: 30 },
		(_, i) => ` ✓ src/views/view-${String(i)}.spec.ts (4 tests) ${String(8 + i)}ms`
	),
	' ❯ src/views/ViewSharingDialog.spec.tsx (6 tests | 2 failed) 212ms',
	'   × shares a view by link 41ms',
	"     → expected 'https://app.example/v/1' to match /\\/v\\/[a-z0-9]{12}$/",
	'   × names no account in the link 12ms',
	'',
	' Test Files  1 failed | 30 passed (31)',
	'      Tests  2 failed | 124 passed (126)'
].join('\n');

// #272's Session for Ticket 3, still running: it says little and calls a lot
export const RUNNING: readonly Passage[] = [
	{
		say: 'Reading the Ticket and the views feature before I change anything.',
		parallel: 3,
		calls: [
			read('packages/web-client/src/features/saved-views/index.ts'),
			read('packages/web-client/src/features/saved-views/store.ts', 120),
			read('docs/share-links.md', 30),
			glob(
				'packages/web-client/src/features/saved-views/**/*.tsx',
				VIEWS.map(
					(v) => `${WORKTREE}/packages/web-client/src/features/saved-views/components/${v}/${v}.tsx`
				)
			),
			grep('shareLink|share_link', []),
			grep('ownerId', [
				`${WORKTREE}/packages/web-client/src/features/saved-views/store.ts`,
				`${WORKTREE}/packages/api/src/views/owner.ts`
			])
		]
	},
	{
		say: 'No share link exists yet. The store keys views by owner, so a link needs its own id.',
		calls: [
			read(DEEP, 200),
			bash(
				`ls ${WORKTREE}/packages/web-client/src/features/saved-views/components/ViewSharingDialog/__tests__/`,
				''
			),
			// an Edit that missed, and a tool that failed with nothing to say
			edit(
				'packages/web-client/src/features/saved-views/store.ts',
				'export type View = {',
				'export interface View {',
				true
			),
			{ name: MCP, input: { token: 'surface.raised', theme: 'dark' }, result: '', error: true },
			{
				name: MCP,
				input: { token: 'surface.raised', theme: 'dark', variant: 'high-contrast' },
				result: [
					{ type: 'text', text: '{"token":"surface.raised","value":"oklch(0.27 0.01 260)"}' }
				]
			},
			edit(
				'packages/web-client/src/features/saved-views/store.ts',
				'export interface View {',
				'export interface View {\n\tshareId: string | null;'
			)
		]
	},
	{
		// right-to-left text from the Ticket, quoted back as the Coding agent read it
		say: 'The Ticket quotes the Hebrew copy for the dialog: "שתף את התצוגה הזו באמצעות קישור" — keeping it as the translators wrote it. 🔗',
		calls: [
			read('packages/web-client/src/i18n/he.json', 60),
			edit(
				'packages/web-client/src/i18n/he.json',
				'"share": "שתף"',
				'"share": "שתף את התצוגה הזו באמצעות קישור"'
			),
			read('packages/web-client/src/i18n/ar.json', 60),
			edit(
				'packages/web-client/src/i18n/ar.json',
				'"share": "مشاركة"',
				'"share": "شارك هذا العرض عبر رابط"'
			)
		]
	},
	{
		// the long stretch: every component checked for the old owner prop, one Read and one Grep each
		say: 'Every view component reads ownerId; checking each one for the share id before I rename the prop.',
		calls: Array.from({ length: 300 }, (_, i) => {
			const v = VIEWS[i % VIEWS.length] ?? 'ViewList';
			const path = `packages/web-client/src/features/saved-views/components/${v}/variants/${v}.variant-${String(i)}.tsx`;
			if (i % 50 === 49) return edit(path, 'ownerId', 'shareId', true);
			if (i % 3 === 2) return edit(path, 'props.ownerId', 'props.shareId');
			if (i % 3 === 1) return grep(`${v}.*ownerId`, i % 2 === 0 ? [] : [`${WORKTREE}/${path}`]);
			return read(path, 12);
		})
	},
	{
		say: 'Running the views specs.',
		calls: [
			bash('npm test -- packages/web-client/src/features/saved-views', failingTests, true),
			read('packages/web-client/src/features/saved-views/share.ts', 30)
		]
	},
	{
		say: 'The link id was the view id. Making a random 12-character one instead. ✨',
		calls: [
			{
				name: 'Write',
				input: {
					file_path: `${WORKTREE}/packages/web-client/src/features/saved-views/share-id.ts`,
					content:
						"import { randomBytes } from 'node:crypto';\n\nexport const shareId = () => randomBytes(9).toString('base64url').toLowerCase().slice(0, 12);\n"
				},
				result: `File created successfully at: ${WORKTREE}/packages/web-client/src/features/saved-views/share-id.ts`
			},
			bash('npm test -- packages/web-client/src/features/saved-views', '')
		]
	}
];

// #272's Session for Ticket 1, ended: a check that went red, its fix, a commit with an emoji in its message
export const FINISHED: readonly Passage[] = [
	{
		say: 'Starting on the view model.',
		parallel: 4,
		calls: [
			read('packages/api/src/views/model.ts'),
			read('packages/api/src/views/owner.ts'),
			glob('packages/api/src/views/**/*.spec.ts', [
				`${WORKTREE}/packages/api/src/views/model.spec.ts`
			]),
			grep('class View\\b', [`${WORKTREE}/packages/api/src/views/model.ts`])
		]
	},
	{
		say: 'Adding the owner to the model.',
		calls: [
			edit('packages/api/src/views/model.ts', 'name: string;', 'name: string;\n\towner?: string;'),
			bash(
				'npm run typecheck',
				[
					'> app@1.0.0 typecheck',
					'> tsc --noEmit',
					'',
					"packages/api/src/views/model.ts(30,5): error TS18048: 'view.owner' is possibly 'undefined'.",
					"packages/api/src/views/owner.ts(12,14): error TS2345: Argument of type 'string | undefined' is not assignable to parameter of type 'string'."
				].join('\n'),
				true
			)
		]
	},
	{
		say: 'تحقق: المالك مطلوب دائماً. Making the owner required instead of guarding every use.',
		calls: [
			edit('packages/api/src/views/model.ts', 'owner?: string;', 'owner: string;'),
			bash('npm run typecheck', ''),
			bash(
				'npm test -- packages/api/src/views',
				' Test Files  4 passed (4)\n      Tests  31 passed (31)'
			)
		]
	},
	{
		say: 'Ticket 1 is built. 🎉',
		calls: [
			bash(
				'git commit -am "Custom views: models 🧱"',
				'[nightjar/272 a1b2c3d] Custom views: models 🧱\n 2 files changed, 14 insertions(+), 3 deletions(-)'
			)
		]
	}
];
