# Doherty Threshold

People stay productive when the system answers within about 400 ms. Past that, attention drifts and they lose the thread of the task.

## Apply

- Acknowledge every input within 100 ms: a pressed state, a toggle that flips, a row that appears.
- Aim for the result within 400 ms. When it will take longer, show that work is happening: a spinner or skeleton past about 1 s, a progress bar with an estimate past about 10 s.
- Update the UI optimistically when the action rarely fails (a like, a reorder, a toggle), and roll back with a message when it does fail.
- Keep layout stable while loading: reserve space for what is coming, so nothing jumps.
- Keep UI transitions short (about 150–300 ms); never make the person wait for an animation.
- Load what the first view needs first; defer the rest.

## Look for

- A click that starts a request with no immediate change on screen. In code: an `await fetch(...)` (or similar) before any state change or pending flag, a button with no disabled or busy state while its request runs.
- No loading state for data that takes more than a second (a blank area, or stale data with no sign it is refreshing).
- A spinner with no end for a task that takes more than about 10 s, where progress or an estimate is known.
- Layout shift as content arrives (images without dimensions, lists that push the page down).
- Animations or transitions over about 400 ms on frequent actions; debounce delays over about 300 ms on search-as-you-type.
- Polling or refresh intervals that leave visible state stale for longer than the person would expect.

## Severity

- **High**: no feedback at all on an action, so the person clicks again and double-submits, or thinks it failed.
- **Medium**: a wait over 1 s with no loading indication; layout shift that moves a target under the pointer.
- **Low**: a slow transition; a spinner where a skeleton would set better expectations.

## Fix

- Set a pending state synchronously in the handler, before the request.
- Disable or mark busy the button while its request runs.
- Add a skeleton or spinner for waits over 1 s, progress for waits over 10 s.
- Reserve space with fixed dimensions or `aspect-ratio`.
- Shorten transitions; apply optimistic updates where failure is rare and reversible.

## Not a violation

- A deliberate delay that protects the person (a hold-to-confirm on a destructive action, an undo window).
- Work that is genuinely long and already shows clear progress.

## Further reading

- [Doherty Threshold on Laws of UX](https://lawsofux.com/doherty-threshold/): the law, its origin, and the research behind it.
- [Response Times: The 3 Important Limits (Nielsen Norman Group)](https://www.nngroup.com/articles/response-times-3-important-limits/)
