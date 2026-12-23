// The point a fake never finishes, as a run killed there: the call waits forever, so nothing after it runs, the run's clean-up included. Nothing in the build loop knows of it.
export class DiePoint<Name extends string> {
	private armed: {
		readonly name: Name;
		readonly when: () => boolean;
		readonly reached: () => void;
	} | null = null;

	// From now on the first call named `name` while `when` holds never finishes, and nothing of it lands; the promise settles once a run reaches it. A point dies once, so the next run goes past it.
	at(name: Name, when: () => boolean = () => true): Promise<void> {
		return new Promise((reached) => {
			this.armed = { name, when, reached };
		});
	}

	// What a fake calls first in the call `name` names: a promise that never settles when the run dies here, else null and the call goes on.
	reached(name: Name): Promise<never> | null {
		const armed = this.armed;
		if (armed?.name !== name || !armed.when()) return null;
		this.armed = null;
		armed.reached();
		return new Promise<never>(() => undefined);
	}
}
