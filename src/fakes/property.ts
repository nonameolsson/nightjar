// Holds a Property (GLOSSARY.md): what must be true for every input, tested against many made-up ones (fast-check). The check runs the same inputs every time, so a Feature that did nothing wrong never goes red; `npm run properties` hunts, with new inputs each time and many more of them.
import { assert, type Property } from 'fast-check';

// Vitest gives a run its mode in MODE; `npm run properties` sets it.
const HUNTING = process.env.MODE === 'hunt';

// Await it: fast-check answers later, and a broken Property no one waits for fails no test.
export const holds = <T>(property: Property<T>): Promise<void> =>
	assert(property, HUNTING ? { numRuns: 5_000 } : { numRuns: 200, seed: 1 });
