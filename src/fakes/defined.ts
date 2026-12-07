// A value a spec knows is there, such as the first of a list it just made or a response's body: anything missing fails the spec where it was looked for, so the spec names no type for it.
export function defined<T>(value: T, what = 'value'): NonNullable<T> {
	if (value === undefined || value === null) throw new Error(`no ${what}`);
	return value;
}
