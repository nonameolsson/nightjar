# Coding standards

What the reviewer holds a diff to. Each is a judgement call; anything `tsc`, `eslint` or a spec can enforce is enforced there, not here.

- **No toolchain assumed.** Nothing in Nightjar may assume a language, package manager or test runner of the repo it builds. A command that depends on one comes from `factory.json`. A list of known runners may make a guess a person sees and can correct, as `nightjar init` guesses the check command and `nightjar doctor` warns about an `allowedCommands` pattern; it never decides what Nightjar does or shows without that person, as marking a Session's command a check would.
- **Signals, not labels.** The build loop and every file outside the adapters speak of Signals (`src/signals.ts`). A label, tag or status name belongs to an adapter, which maps it.
- **Specs beside code.** A change to behaviour brings its `*.spec.ts` beside the file; a spec that needs a machine uses the stand-ins in `src/fakes/`.
- **Comments say why.** One line, only where the code cannot explain itself: a complex rule, or a reason not visible from the code.
- **The surrounding style.** New code matches the neighbouring file's naming, comment density and idiom.
- **Specs read no host state.** A spec never leans on a pid, port, clock or path of the machine it runs on: a pid it calls dead is one that has exited, a port comes from the OS, time is injected.
- **The guide moves with the code.** A change to a command, flag, default or `factory.json` key that a page in `docs/guide/` shows updates that page in the same diff, as it updates the README; a default the guide quotes is a row in `scripts/guide-values.spec.ts`, which fails until the page says the new value. The guide stays the short path: a new detail goes in the README, and the guide links to it.
- **DESIGN.md moves with the stylesheet.** A change to `src/ui-style.ts` that changes a token, a mark, or how a component looks or behaves updates `DESIGN.md` in the same diff, as the CSS is its source (`src/ui-style.spec.ts` holds the colours to it; the rest is this rule).
- **A page's rule names its page.** `STYLE` is inlined by every page, so a rule meant for one page scopes to that page's own class or attribute, never a bare element or class another page also has: `header span.state`, written for the Session page, also turned the run header's pill blue.
- **`trusted` is for markup the code builds.** `html` refuses a `string` so that text goes through `escape`; `trusted` is for markup made another way (an inline script), never to quiet the type error on a value that came from outside.
- **A missing value says it is missing.** On the page, a value the page has not read shows as not known, in words; it never falls back to another fact the same card already shows, as a title falling back to the id it sits under.
- **A comment names no other ticket.** "#36 will add a title" is stale the day #36 merges; say what the code does now.
- **One source order.** Tab and a screen reader follow the page's source, so a layout that shows another order with CSS `order` or grid placement puts what a person sees out of step with what they reach (WCAG 2.4.3, 1.3.2). A layout that must read in two orders puts the source in one of them and accepts that Tab is out of step in the other; the Ticket that asks for it names which, and the review holds the diff to that.
