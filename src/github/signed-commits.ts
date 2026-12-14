// Whether GitHub's rules for a branch require signed commits, which `doctor` holds a server's git to (docs/adr/0050).
import { z } from 'zod';
import { GitHubApi, type GhRunner } from './api.js';

const RulesSchema = z.array(z.object({ type: z.string() }));
const ProtectionSchema = z.object({ enabled: z.boolean() });

// True when a ruleset, or the branch's classic protection, requires signed commits. A rule GitHub will not show this login (the classic one needs admin) counts as none: the first signed-commit refusal of a build would still say it.
export async function requiresSignedCommits(
	repo: string,
	gh: GhRunner,
	branch: string
): Promise<boolean> {
	const api = new GitHubApi(repo, gh);
	const path = `repos/${repo}/branches/${encodeURIComponent(branch)}`;
	const rules = await api.find(
		'read the branch rules',
		[`repos/${repo}/rules/branches/${encodeURIComponent(branch)}`],
		RulesSchema
	);
	if (rules?.some((r) => r.type === 'required_signatures') === true) return true;
	const raw = await api.raw([`${path}/protection/required_signatures`]);
	if (!raw.ok) return false;
	try {
		return ProtectionSchema.parse(JSON.parse(raw.out)).enabled;
	} catch {
		return false;
	}
}
