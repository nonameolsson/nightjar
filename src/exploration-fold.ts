// The part of an Exploration's write-up that a person opens (docs/adr/0073): folded on a Tracker that can fold text, and standing under its own headings on one that can't.
const OPEN = '<details>\n<summary>Reproduction, probable fix and side effects</summary>\n\n';
const CLOSE = '\n\n</details>';

export const foldedWriteUp = (held: string): string => `${OPEN}${held}${CLOSE}`;

// The comment for a Tracker that can't fold text. One with no such fold comes back as it is.
export function unfoldedWriteUp(body: string): string {
	const start = body.indexOf(OPEN);
	const end = body.lastIndexOf(CLOSE);
	if (start < 0 || end < start) return body;
	return `${body.slice(0, start)}${body.slice(start + OPEN.length, end)}${body.slice(end + CLOSE.length)}`;
}
