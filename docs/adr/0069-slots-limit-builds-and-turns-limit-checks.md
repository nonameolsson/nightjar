# Slots limit builds, and Turns limit checks

A run with several Slots (ADR 0008) starts each build's check the moment its Session ends, so five builds can put five whole test suites on one machine at once. On the Mac that builds Nightjar, the median wait after a Session was 7 minutes with one build checking, 13 with three and 28 with five, so checks per hour peaked at three and fell after that. Fewer Slots would cure it, but Slots also hold Sessions, which mostly wait on a model and load the machine little. So a run now has a second number, its Turns: how many checks run at once, whatever the number of Slots.

- **What takes a Turn.** The check, wherever it runs (a Ticket, a Step, a round, a Pull-check fix or a Conflict fix), the Base run, the Proof run and the Verifier's specs. `quickCheck` and `setup` take none, as they are short. A command a Session runs in its sandbox takes none, as Nightjar does not start it.
- **The person's number.** `parallelChecks` in the person's own `config.json`, 1 to 8 and 3 by default, taken up by a running Nightjar when it changes (ADR 0067). How much a machine can carry is the machine's, so no repo sets it.
- **The order.** First come, first served, with two exceptions: every command in the base worktree goes first, and then a Flake re-run, so work that has waited once finishes before new work starts. A Turn is given back when its command ends.
- **Why every command in the base worktree, and not the Base run alone.** A Base run's answer can free several Features, so it goes first. But the base worktree is used by one piece of work at a time, and a Proof run or the Verifier's specs may hold it. If their commands waited in the last place, a Base run that waits for the worktree would wait behind the whole line too. Work gets the worktree first and asks for a Turn after that, one for each command. So nothing holds a Turn while it waits for the worktree, and the two queues cannot block each other.
- **Waiting is not working.** The wait for a Turn counts toward no time limit and never makes a Build Stuck. The page and the terminal say what the build waits for. A Stop leaves the line at once. A Pause does not hold checks back, as they cost no money.

## Considered Options

- **Only lower `parallel`.** Rejected: it leaves Slots empty while Sessions could run, to protect the machine from checks.
- **Work the number out from the machine's load.** Rejected for now: a test suite's own workers make load a poor guide, and a fixed number can be reasoned about. It may come back if a fixed one falls short.
- **A key in `factory.json`.** Rejected: one repo is built on machines of different sizes.
- **One check at a time.** Rejected: three at once finished more checks per hour than one.

## Consequences

- A run with more Slots than Turns can have builds that wait with no Session running, which looks idle unless the page says why.
- The limit is one run's. It holds for the machine because one building run per person holds the run lock (ADR 0022).
- A run with one Slot is unchanged.
