// The words a POSIX shell reads in a line of plain words, single-quoted ones and backslash escapes. A character the shell would act on where it stands unquoted is a fault, so a command that holds one fails its spec.
export function shellWords(line: string): string[] {
	const words: string[] = [];
	let word: string | null = null;
	for (let i = 0; i < line.length; i += 1) {
		const c = line.charAt(i);
		if (c === ' ') {
			if (word !== null) words.push(word);
			word = null;
		} else if (c === "'") {
			const end = line.indexOf("'", i + 1);
			if (end < 0) throw new Error(`a quote left open in ${line}`);
			word = `${word ?? ''}${line.slice(i + 1, end)}`;
			i = end;
		} else if (c === '\\') {
			i += 1;
			word = `${word ?? ''}${line.charAt(i)}`;
		} else {
			if (/[\t\n$`"|&;<>()*?[\]{}!#]/.test(c) || (c === '~' && word === null))
				throw new Error(`the shell would act on ${c} in ${line}`);
			word = `${word ?? ''}${c}`;
		}
	}
	return word === null ? words : [...words, word];
}
