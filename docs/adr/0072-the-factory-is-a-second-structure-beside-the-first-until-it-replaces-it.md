# The factory is a second structure beside the first, until it replaces it

`nightjar ui` spreads what waits on a person over many places. Today, the Board, the Table and the Overview list the same Features in four shapes, answering one leads to another page, and on Measures or the Survey only a count says that something waits. A clickable prototype compared four directions, and one was picked: every Feature a window on one wall, and under it one list and the open Feature. Changing the page a person works in every day to that structure in one step would leave them no way back if it does not hold up in real use.

So the page gets a second structure, **the factory**, at `/factory`, beside the first. It is built in four stages: the wall and answers in place, the Logbook in the Feature, the pages about the work, then the rest and the switch.

- **It replaces the first structure, or it goes.** The factory is not an eighth view, and not a page to keep beside the others. While both stand, today's page is the default, and it changes in one place: a line at the sidebar's foot that opens the factory.
- **It is not a look.** This amends ADR 0063 on one point: a look never changes the page's structure. Quiet, Dusk and Dusk 2 dress the first structure. The factory wears Dusk 2 (ADR 0068) whichever look the person chose, and follows their theme. A look is a taste, which each browser keeps for good; a structure is Nightjar's to choose, and there is one in the end.
- **It works out nothing twice.** The wall is worked out by one pure module, `src/ui-wall.ts`, which takes each Standing from the one rule and each Cause from the one fold (ADR 0024, ADR 0030). The rule for what is in Your move moved there from the page, and Today reads it too, so the two structures cannot count differently.
- **The record opens in the Feature.** The open Feature has tabs: Your move, Summary, Map, Entries and Details. A Session opens where the tabs are, under one way back. The Logbook page and the Session page keep their addresses, and one set of functions and browser scripts draws and runs each part on both pages. A phone has the wall and the list, the open Feature and an open Session as a screen each, and its Back leads from the last to the first.
- **A phone has four groups as counts.** Every Feature is a window where the wall has room. At 760px and below, Pull request, Queue, Shelf and Merged are a name and a count that lists the group, as their windows pushed the list far down for groups a person rarely needs there. Your move and Building keep every window, and the list and the search still hold every Feature.
- **It is made to come out again.** The page, its browser scripts and its styles are modules of their own, and only `src/ui.ts` draws the page. Some shared modules know of it too. "Taking the factory away", below, names them.

**What ends the time with both.** Stage 4 does, once the factory has been used for real work for a while. If it holds up, it becomes the page `nightjar ui` opens, and Today, the Board, the Table, the Overview, the Fleet, the drawer and the sidebar go. If it does not, the factory goes. Neither is kept as a setting.

## Taking the factory away

If the factory goes, these go with it:

- **Its own files:** `src/ui-factory.ts`, `src/browser/factory.ts`, `src/browser/factory-acts.ts`, `src/browser/factory-session.ts`, `src/browser/factory-values.d.ts`, `src/session-order.ts`, `src/browser/tsconfig.factory.json` (and its step in `package.json`'s `typecheck:browser`) and `src/styles/factory.css` (and its entry in `SHEETS`, `src/ui-style.ts`). `src/guarded-change.ts` goes too, as only the factory shows a guarded change.
- **In `src/ui.ts`:** its two routes, `drawFactory`, `openedFeature`, `openBook` with its `noBookWords`, `unlistedFeature`, the `in=factory` that leaves the Logbook out of a Feature's fragment, `factorySessionEvents`, `sessionHeading`, `sessionsAt`, the line in the sidebar and the `?from=factory` way back on a Logbook page and on two tries compared.
- **In the model:** all of `src/ui-wall.ts` but the rule for what is in Your move and its Causes (`asksOfYou`, `cardCause`, `pullCause`, `yourMoveOf`), which Today reads.
- **In shared code:** `withPlaces` and `withSessions` in `src/html.ts`, what `swapIn` keeps in `src/browser/morph.ts`, the `back` of `compareHtml` in `src/ui-compare.ts`, the `/factory` match in `src/ui-handbook.ts`, `back` in `src/ui-links.ts` and `src/ui-trail.ts`, `inPlace` and `changeHtml` in `src/ui-drawer.ts`, `fleetOffers` in `src/ui-fleet.ts` with `lineOffers` in `src/ui-fleet-actions.ts`, `replyHold` in `src/browser/reply.ts`, `data-holds-look` in `src/browser/theme.ts`, `mapShut` on what `startMap` gives in `src/browser/map.ts`, `resized` on what `startSession` gives in `src/browser/session.ts`, `data-holds-parts` in `src/browser/map.ts`, `src/browser/tabs.ts`, `src/browser/transcript.ts`, `src/browser/session.ts` and `src/browser/session-actions.ts`, `SESSION_ACTIONS_PART` in `src/ui-session-actions.ts`, and the detail that stands under its line (`under` in `src/ui-transcript.ts`, `LineDetail` in `src/ui.ts`).
- **In shared styles:** `.fy-open` in `book.css`, `drawer.css` and `dusk2.css`, and `.side-factory` in `sidebar.css`, `dusk.css` and `dusk2.css`. The window heights at which the sidebar's roof gives way, in both Dusk files, were raised for that line.
- **Around it:** the specs of all these, the `wall` scenario of `npm run ui:dev`, and what the docs, `GLOSSARY.md` and `DESIGN.md` say of the page.

A search of the repo for `fy-`, `side-factory`, `/factory` and `the factory` finds what a later change added. "The factory" is also the docs site's and the Dusk looks' word for their drawing, which stays.

## Considered Options

- **Change today's page step by step.** Rejected: the wall, the list and the open Feature only answer the problem together, and a page half changed is worse than either.
- **A fourth look.** Rejected: a look would then decide where a person answers, and every page, spec and Article would have to hold for two structures for good.
- **An eighth view in the sidebar.** Rejected: it adds one more list of the same Features to the views it is meant to replace.
- **A flag that swaps the page.** Rejected: a person could not go back in the middle of their work, and would have to restart the page to compare.

## Consequences

- Until stage 4, a change to what a Feature says is looked at in both structures. Shared words live in modules both import (`src/ui-wall.ts`, `src/ui-reads.ts`), never in one page for the other to reach up to.
- The factory needs no value in Quiet or Dusk, but every colour it uses is a token with a value in Dusk 2's light and dark, held to WCAG AA by a spec.
- Stage 4 decides what a person on the Quiet look gets.
