// The nightjar plugin's skills as copied into a repo's .claude/skills, by `init --skills` or init's tour. Each copy's SKILL.md carries, in a comment under its frontmatter, the release that wrote it and a hash of its text (src/stamp.ts), so `doctor` can name a stale copy and `upgrade` can bring an untouched one up to date.
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lineDiff, type DiffLine } from './line-diff.js';
import { hashOf, runningRelease, standingOf, type Standing } from './stamp.js';

// each skill is one SKILL.md, the file the record covers; src/skill-copies.spec.ts holds that
export const SHIPPED_SKILLS = fileURLToPath(new URL('../plugin/nightjar/skills/', import.meta.url));
export const SKILLS = ['setup', 'feature', 'diagnose', 'today'] as const;

type Skill = (typeof SKILLS)[number];

// each is copied as nightjar-<folder>, so the copy is named as in the plugin's /nightjar:<folder>
export const copyName = (folder: Skill) => `nightjar-${folder}`;
const copyFolder = (folder: Skill) => `.claude/skills/${copyName(folder)}`;

// the comment that records a copy, on a line of its own
const STAMP = /^<!-- nightjar:skill release=(\d+\.\d+\.\d+) hash=([0-9a-f]{12}) -->(?:\r?\n|$)/m;
const FRONTMATTER = /^---\n[\s\S]*?\n---\n/;

// The SKILL.md a copy of the shipped skill holds: named as its folder, with the record under the frontmatter, which must stay at the very start of the file. The blank line before the record keeps a Markdown formatter from adding one, which would read as an edit.
export function renderSkill(folder: Skill, release: string = runningRelease()): string {
	const text = readFileSync(join(SHIPPED_SKILLS, folder, 'SKILL.md'), 'utf8')
		.replace(/\r\n/g, '\n')
		.replace(/^(---\nname: )\S+/, `$1${copyName(folder)}`);
	const under = (record: string) =>
		text.replace(FRONTMATTER, (frontmatter) => `${frontmatter}\n${record}`);
	// the hash covers the whole file but the record's own line
	const hash = hashOf(under(''));
	return under(`<!-- nightjar:skill release=${release} hash=${hash} -->\n`);
}

// Copies the shipped skill into the root's .claude/skills; false where one is there already, which is kept as it is.
export function copySkill(root: string, folder: Skill): boolean {
	const target = join(root, copyFolder(folder));
	if (existsSync(target)) return false;
	cpSync(join(SHIPPED_SKILLS, folder), target, { recursive: true });
	writeFileSync(join(target, 'SKILL.md'), renderSkill(folder));
	return true;
}

// A copy a repo holds, and how it stands against its record.
export interface SkillCopy {
	readonly folder: Skill;
	readonly name: string;
	// its SKILL.md, from the repo's root
	readonly file: string;
	readonly text: string;
	readonly standing: Standing;
}

// The copies the repo holds; a skill it does not have is none of them.
function skillCopies(root: string): SkillCopy[] {
	return SKILLS.flatMap((folder) => {
		const file = `${copyFolder(folder)}/SKILL.md`;
		const path = join(root, file);
		if (!existsSync(path)) return [];
		const text = readFileSync(path, 'utf8');
		const record = STAMP.exec(text);
		const standing = standingOf({
			release: record?.[1] ?? null,
			hash: record?.[2] ?? null,
			body: text.replace(STAMP, ''),
			closed: true
		});
		return [{ folder, name: copyName(folder), file, text, standing }];
	});
}

const byHand = ({ folder }: SkillCopy) =>
	`to update it by hand, move ${copyFolder(folder)} out of .claude/skills, run \`nightjar init --skills\`, and put your changes into the new copy`;

const noRecord =
	'records no release or hash (an older release wrote it), so it cannot be told from an edited one';

// What `doctor` says of each copy older than this release; nothing of the others.
export function skillLines(
	root: string
): { readonly name: string; readonly status: 'warn'; readonly detail: string }[] {
	return skillCopies(root)
		.filter(({ standing }) => standing.older && !standing.newer)
		.map((copy) => {
			const { standing, file } = copy;
			const older = `${file} was written by release ${standing.release ?? ''}, older than this release ${runningRelease()}`;
			const detail =
				standing.kind === 'unmarked'
					? `${file} ${noRecord}; ${byHand(copy)}`
					: standing.kind === 'edited'
						? `${older}, and was edited since; \`nightjar upgrade\` leaves it alone; ${byHand(copy)}`
						: `${older}, and is untouched; run \`nightjar upgrade\` to bring it up to date`;
			return { name: `skill ${copy.name}`, status: 'warn', detail };
		});
}

// What `upgrade` does with a copy that is not current.
export type SkillUpdate =
	// the file's new text, and the lines that change: the copy is untouched and differs from this release's
	| {
			readonly kind: 'rewrite';
			readonly copy: SkillCopy;
			readonly text: string;
			readonly diff: readonly DiffLine[];
	  }
	// left alone: edited, or with no record, and older than this release
	| { readonly kind: 'by-hand'; readonly copy: SkillCopy; readonly why: string };

// Each copy's update; a current copy, an edited one of this release and one a newer release wrote have none.
export function planSkillUpdates(root: string): SkillUpdate[] {
	return skillCopies(root).flatMap((copy): SkillUpdate[] => {
		const { standing, text: held } = copy;
		if (standing.newer) return [];
		if (standing.kind !== 'untouched') {
			if (!standing.older) return [];
			const why =
				standing.kind === 'edited'
					? `it was edited since release ${standing.release ?? ''} wrote it`
					: `it ${noRecord}`;
			return [{ kind: 'by-hand', copy, why: `${why}; ${byHand(copy)}` }];
		}
		const old = held.replace(/\r\n/g, '\n');
		const current = renderSkill(copy.folder);
		if (old === current) return [];
		// a file saved with `\r\n` keeps its line ends
		const text = held.includes('\r\n') ? current.replace(/\n/g, '\r\n') : current;
		return [{ kind: 'rewrite', copy, text, diff: lineDiff(old, current) }];
	});
}

export function writeSkillUpdate(
	root: string,
	update: Extract<SkillUpdate, { kind: 'rewrite' }>
): void {
	writeFileSync(join(root, update.copy.file), update.text);
}
