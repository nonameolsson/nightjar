// One rule an Adapter must keep; any test runner runs it as `it(c.name, () => c.run(harness))`.
export interface ContractCase<Harness> {
	readonly name: string;
	readonly run: (harness: Harness) => Promise<void>;
}

// Whether `value` has `key`: the check is exactly what the narrowed type says, so a suite holds an optional method to be there by it rather than by naming the type.
export const has = <T extends object, K extends keyof T>(
	value: T,
	key: K
): value is T & Required<Pick<T, K>> => value[key] !== undefined;
