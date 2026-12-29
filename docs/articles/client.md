# Read a run from your own code

Show what Nightjar is doing in your own tool: a status bar, a chat bot, a dashboard. The package exports the reader [`nightjar ui`](reference/cli.md#nightjar-ui) uses, and the check [`nightjar doctor`](reference/cli.md#nightjar-doctor) runs on a Feature's Tickets.

## Before you start

- Node 24 or later.
- A repo where Nightjar runs, with its `factory.json`. A run does not have to be going.

## Install

```bash
npm install @nonameolsson/nightjar
```

The package is ES modules only: name your file `.mjs`, or set `"type": "module"` in your `package.json`.

## Read a run

1. Save this as `status.mjs`:

   ```js
   import { readRun, runBanners } from '@nonameolsson/nightjar/run';

   const read = readRun('.');
   if (!read.supported) {
     console.log(`A newer Nightjar wrote this run (format ${read.format}): upgrade to read it.`);
   } else {
     console.log(`Run: ${read.run.state}`);
     for (const slot of read.busySlots)
       console.log(`Building #${slot.feature.id} ${slot.feature.title}: ${slot.kind}`);
     for (const build of read.builds)
       console.log(`#${build.feature.id} ${build.state} ${build.pullUrl ?? ''}`);
     for (const banner of runBanners(read, new Date())) console.log(banner.text);
   }
   ```

2. Run it in the repo:

   ```bash
   node status.mjs
   ```

   While a run builds, it prints something like:

   ```text
   Run: building
   Building #272 Custom views: build
   #266 draftOpened https://github.com/acme/widgets/pull/296
   #270 handedBack
   #272 building
   ```

   In a repo where Nightjar has not run yet, it prints `Run: never`.

[`readRun`](reference/package-run.md#readrun) reads the repo's `.factory/` and `factory.json`, and never throws. Check [`supported`](reference/package-run.md#runread) first: a `.factory/` written by a newer Nightjar is one this reader does not know. The rest is a [`RunView`](reference/package-run.md#runview): the run's [`state`](reference/package-run.md#runlife), the busy [Slots](words.md), each building one Feature, and the repo's [Builds](reference/package-run.md#repobuild). [`runBanners`](reference/package-run.md#runbanners) says a Pause or a warning in the words [`nightjar ui`](reference/cli.md#nightjar-ui) uses.

The view also names the run's two accounts: `trackerAccount`, which it builds as, and [`claudeAccount`](reference/package-run.md#claudeaccount), which its Sessions bill. The second can hold a person's email and organization, so show it only on their own machine.

With a [Login pool](unattended.md#use-more-than-one-claude-login), [`pool`](reference/package-run.md#poolloginstate) gives each login in order: free, paused with its own Pause, or signed out. Each busy Slot's [`login`](reference/package-run.md#busyslot) is the one its Session runs on. An `account` in the pool is as private as `claudeAccount`; a login's `name` is not.

## Follow a run as it changes

Swap `readRun` for [`watchRun`](reference/package-run.md#watchrun). It calls you with the run state at the start, then each time it changes:

```js
import { watchRun } from '@nonameolsson/nightjar/run';

const watch = watchRun('.', (read) => {
  if (read.supported) console.log(`Run: ${read.run.state}`);
});
process.on('SIGINT', () => watch.close());
```

Call `close` to stop watching.

## Read every repo

A run records each repo it builds in. [`readRepos`](reference/package-run.md#readrepos) lists them, so you can read each one:

```js
import { readRepos, readRun } from '@nonameolsson/nightjar/run';

for (const repo of readRepos()) {
  const read = readRun(repo.root);
  console.log(`${repo.name}: ${read.supported ? read.run.state : 'unsupported'}`);
}
```

[One Feature, many repos](many-repos.md) explains when a run builds in more than one repo.

## Check a Feature's Tickets

[`checkTickets`](reference/package-tickets.md#checktickets) holds a Feature's Tickets to the [Ticket contract](../ticket-contract.md), as [`nightjar doctor`](reference/cli.md#nightjar-doctor) does. It is pure: you read the Feature and its Tickets from your Tracker, and pass them in.

1. Save this as `tickets.mjs`:

   ```js
   import { buildOrder, checkTickets, tallyChecks } from '@nonameolsson/nightjar/tickets';
   /** @import { Ticket } from '@nonameolsson/nightjar/tickets' */

   const feature = { id: '12', title: 'Dark mode', body: 'Let people pick a dark theme.' };
   /** @type {Ticket[]} */
   const tickets = [
     {
       id: '14',
       title: 'Remember the theme',
       body: 'Keep the theme across visits.\n\n## Acceptance criteria\n\n- [ ] a reload keeps the theme',
       open: true,
       signals: ['ready'],
       blockedBy: [{ id: '13', open: true }]
     },
     {
       id: '13',
       title: 'Add a theme toggle',
       body: 'A toggle in the header.',
       open: true,
       signals: ['ready'],
       blockedBy: []
     }
   ];

   const checks = checkTickets(feature, tickets, [], (id) => `#${id}`);
   for (const [id, faults] of checks.tickets) console.log(`#${id}: ${faults.join(' ') || 'ok'}`);
   const { meet, of } = tallyChecks(checks);
   console.log(`${meet} of ${of} Tickets meet the contract`);
   console.log(`Build order: ${buildOrder(tickets).map((t) => `#${t.id}`).join(', ')}`);
   ```

2. Run it:

   ```bash
   node tickets.mjs
   ```

   It prints:

   ```text
   #14: ok
   #13: It has no "Acceptance criteria" heading with a checklist under it; add the heading with "- [ ]" items.
   1 of 2 Tickets meet the contract
   Build order: #13, #14
   ```

A Ticket's [`signals`](reference/package-tickets.md#signal) are Signals, not the names your Tracker shows: [`signalsFrom`](reference/package-tickets.md#signalsfrom) turns a Ticket's labels or tags into them. The third argument of `checkTickets` names the repo's [Workflows](workflows.md), and the fourth says how to write an id in a fault. [`buildOrder`](reference/package-tickets.md#buildorder) puts the Tickets in the order a build reaches them.

## What next

- Every export, with its signature: [`@nonameolsson/nightjar/run`](reference/package-run.md) and [`@nonameolsson/nightjar/tickets`](reference/package-tickets.md).
- While the package is 0.x, a release that changes a shape these return is a minor release, named in the [Changelog](../../CHANGELOG.md). A fault's wording may change in any release.
