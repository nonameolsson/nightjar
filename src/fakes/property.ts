// Holds a Property (GLOSSARY.md): what must be true for every input, tested against many made-up ones (fast-check). The check runs the same inputs every time, so a Feature that did nothing wrong never goes red; `npm run properties` hunts, with new inputs each time and many more of them.
import { assert, type Property } from 'fast-check';

// Vitest gives a run its mode in MODE; `npm run properties` sets it.
const HUNTING = process.env.MODE === 'hunt';

// Await it: fast-check answers later, and a broken Property no one waits for fails no test.
// `hunt` is how many inputs a hunt makes up: fewer for a property that starts a process for each, so it ends within a test's time limit. `runs` is how many the check makes up, fewer too where each starts several.
export const holds = <T>(property: Property<T>, hunt = 5_000, runs = 200): Promise<void> =>
	assert(property, HUNTING ? { numRuns: hunt } : { numRuns: runs, seed: 1 });
