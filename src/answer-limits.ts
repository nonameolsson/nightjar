// The length limits of a Session's structured answer, in words for its prompt. Claude Code refuses an answer over one and ends the Session after a few tries, so the Session has to know them before it answers.
const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

// One line for each limit in the schema, each field by its path: `questions[].question` is the `question` of each entry of `questions`.
function limitsIn(schema: unknown, path = ''): string[] {
	if (!isObject(schema)) return [];
	const own = [
		...(typeof schema.maxLength === 'number'
			? [`- \`${path}\`: at most ${String(schema.maxLength)} characters`]
			: []),
		...(typeof schema.maxItems === 'number'
			? [`- \`${path}\`: at most ${String(schema.maxItems)} entries`]
			: [])
	];
	const fields = isObject(schema.properties) ? Object.entries(schema.properties) : [];
	return [
		...own,
		...limitsIn(schema.items, `${path}[]`),
		...fields.flatMap(([name, field]) => limitsIn(field, path === '' ? name : `${path}.${name}`))
	];
}

// The prompt with the limits of its answer's schema after it; the prompt as it is when the schema sets none.
export function withAnswerLimits(prompt: string, schema: object): string {
	const limits = limitsIn(schema);
	return limits.length === 0
		? prompt
		: `${prompt}\n\n# The limits of your answer\n\nThe structured output is refused when a field is over its limit, and the work is lost after a few refusals. Keep each field you give well under its limit, spaces counted. \`[]\` stands for each entry of a list.\n\n${limits.join('\n')}`;
}
