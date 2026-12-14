# Working Memory

The short-term store that holds and works on information during a task. It is small and fades within seconds, so a UI should not ask people to carry things in their heads.

## Apply

- Prefer recognition to recall: show the options, the earlier answers, the item being acted on.
- Keep what a person needs for a decision on the same screen as the decision.
- Let people compare side by side instead of flipping between pages.
- Carry context forward through a multi-step flow: a summary of earlier steps, the name of the item being edited.
- Offer copy buttons and autofill for codes, ids and links, so nothing is transcribed by hand.
- Show visited links and recently used items.

## Look for

- A step that asks about something shown only on an earlier step (a confirmation that does not name what it confirms, a code shown on one screen and asked for on the next).
- Comparisons that require switching tabs or pages.
- Dialogs that cover the information the person needs to answer them.
- Ids, tokens or long strings the person must copy by hand, with no copy button.
- Instructions given once at the top of a long flow, then needed later.
- Visited and unvisited links styled the same where it matters.

## Severity

- **High**: the person must remember a value correctly to complete the task, and a mistake is costly (a confirmation that does not name the item to delete).
- **Medium**: the person must flip between screens to compare or recall.
- **Low**: missing copy buttons on rarely used values; missing visited styles.

## Fix

- Name the item in every confirmation ("Delete Feature #264?").
- Put compared items side by side; keep reference info visible next to the input that needs it.
- Add copy buttons and autofill; add a summary of earlier steps.

## Not a violation

- A secret the person is meant to remember (a password); the UI should still offer a password manager path.

## Further reading

- [Working Memory on Laws of UX](https://lawsofux.com/working-memory/): the law, its origin, and the research behind it.
