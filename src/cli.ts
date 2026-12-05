#!/usr/bin/env node
// A stack trace in the Logbook names the line in src/, not dist/: source maps load only for modules imported after this, so the rest comes in by import().
process.setSourceMapsEnabled(true);
const { runNightjar } = await import('./main.js');
const { why } = await import('./say.js');
const { thisOs } = await import('./sandbox.js');

try {
	process.exit(await runNightjar(process.argv.slice(2), { os: thisOs() }));
} catch (fault) {
	console.error(`nightjar: ${why(fault)}`);
	process.exit(1);
}
