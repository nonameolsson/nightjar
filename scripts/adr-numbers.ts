// How an ADR's number is read from its file's name and from the files that name it (scripts/adr.spec.ts).

// a number below this was taken in sequence; from it on, an ADR has its issue's number
export const FIRST_ISSUE_NUMBER = 1000;

// every digit: an issue's number may have more than four
export const adrNumber = (file: string): string => /^\d*/.exec(file)?.[0] ?? '';

export const repeated = (files: string[]): string[] =>
	files.map(adrNumber).filter((n, i, all) => all.indexOf(n) !== i);

// the numbers missing from the sequential records
export const gaps = (files: string[]): number[] => {
	const taken = new Set(files.map(adrNumber).map(Number));
	const last = Math.max(0, ...[...taken].filter((n) => n < FIRST_ISSUE_NUMBER));
	return Array.from({ length: last }, (_, i) => i + 1).filter((n) => !taken.has(n));
};

// The files of docs/adr that are not named `<number>-slug.md`: the number above zero, padded to four digits, so no number is written two ways
export const misnamed = (files: string[]): string[] =>
	files.filter((f) => !/^(?!0{4}-)(?:\d{4}|[1-9]\d{4,})-[\w-]+\.md$/.test(f));

// the ADR files a text links to
export const linkedFiles = (text: string): string[] =>
	[...text.matchAll(/adr\/(\d{4,}-[\w-]+\.md)/g)].map((m) => m[1] ?? '');

// the ADR numbers a text cites, as `ADR 0021` in prose and as `docs/adr/0021` in a code comment
export const citedNumbers = (text: string): string[] =>
	[...text.matchAll(/\b(?:ADR[ -]|docs\/adr\/)(\d{4,})\b/g)].map((m) => m[1] ?? '');
