// How the command speaks: its own lines, and what a fault says.

export const say = (line: string) => console.log(`nightjar: ${line}`);

export const why = (fault: unknown) => (fault instanceof Error ? fault.message : String(fault));

// What text says with every credential in it hidden: API keys and tokens of the shapes Anthropic, GitHub, Slack and Standard Webhooks give, a Bearer or Basic header's value, a JSON Web Token, and the value after a name such as `token=` or `"api_key":`. For text that leaves the machine, such as a Status note.
const SECRETS: readonly [RegExp, string][] = [
	[/\b(?:sk-ant-|sk-)[A-Za-z0-9_-]{16,}/g, '[hidden]'],
	[/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, '[hidden]'],
	[/\bxox[abposr]-[A-Za-z0-9-]{10,}/g, '[hidden]'],
	[/\bwhsec_[A-Za-z0-9+/=]{16,}/g, '[hidden]'],
	[/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[hidden]'],
	[/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [hidden]'],
	[
		/\b((?:api[_-]?key|access[_-]?token|auth[_-]?token|token|secret|password)["']?\s*[:=]\s*["']?)[^\s"',;}]{4,}/gi,
		'$1[hidden]'
	]
];

export const withoutSecrets = (text: string): string =>
	SECRETS.reduce((said, [shape, hidden]) => said.replace(shape, hidden), text);
