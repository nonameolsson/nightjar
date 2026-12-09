// The clock of `npm run ui:dev`: the instant `NIGHTJAR_UI_NOW` names (an ISO time) when it is set, so the docs' pictures (scripts/site/pictures.ts) shoot the same page on every run, and the machine's clock otherwise.
export const UI_NOW_ENV = 'NIGHTJAR_UI_NOW';

export function uiDevClock(
	env: Readonly<Record<string, string | undefined>> = process.env,
	machine: () => Date = () => new Date()
): () => Date {
	const fixed = env[UI_NOW_ENV];
	if (fixed === undefined || fixed === '') return machine;
	const at = new Date(fixed);
	if (!/^\d{4}-\d{2}-\d{2}T/.test(fixed) || Number.isNaN(at.getTime()))
		throw new Error(`${UI_NOW_ENV} is ${fixed}, not an ISO time such as 2026-11-02T09:30:00Z`);
	return () => new Date(at.getTime());
}
