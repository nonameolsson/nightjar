# Nightjar notifies a person's own devices, and keeps no inbox

A person queues Features and walks away. When one stops, Today's Your move says so, but only to someone who opens the page. The comment on the Tracker reaches nobody either, unless Nightjar acts through a Nightjar App: without one the comment is the person's own, and GitHub does not notify a person of their own actions (ADR 0051). An inbox or a feed in `nightjar ui` was asked for. But Your move is that inbox already, and no list on a page can reach a person who has closed it.

So Nightjar sends a **Notification** to the person's own devices, and the page gets no new list:

- **Your move stays the only list of what needs the person.** A Notification points at the page and is never something to clear there. A row leaves Your move when it no longer needs the person, never because they read it.
- **Three things send one.** A Feature is handed back, whatever its Cause. A draft pull request is ready for the person's review. The whole run has stopped until the person acts, as after a failed Claude login. A Ticket built, a Retry, and a Pause that ends by itself (a Usage limit, the Daily limit) send none. Nor does a run the person stopped.
- **Nightjar sends it itself, by Web Push.** The person's browser gives Nightjar an address at Apple's, Google's or another push service. Nightjar encrypts each message for that browser, so the service that carries it cannot read it. The run sends, so `nightjar ui` need not be running for a Notification to arrive.
- **It says the move, then the Feature.** "Answer 2 questions", then the Feature's id and title. The move is in the words the page and the comment on the Tracker use. It holds no error output and no code, as it shows on a locked screen.
- **A tap opens the page, and nothing is done from the Notification.** It opens the Feature's page, or Today for a run that stopped. A Go from a lock screen would start a build without the person reading why the last one stopped.
- **One for each Feature at a time, at any hour.** A newer Notification about a Feature replaces the one before it. Quiet hours are the phone's to keep, so Nightjar has no setting for them.
- **`nightjar ui` tells of a run that crashed.** A run that died can send nothing. The page is a process of its own, so while it runs it notices and sends. When it is off too, the next run hands the Stranded Feature back (ADR 0024), which sends one.
- **Each device is turned on by itself.** Settings has a button for the device in hand, a test message, and the list of devices, each with Remove. This is the person's own and stays on their machine: `factory.json` has no key for it, and there is no switch for each kind of event.

## Considered Options

- **An inbox in `nightjar ui`, with read and unread.** Rejected: a person could mark a Feature read while its build still waits on them. It would also be a second list of the same Features, where the factory page is meant to leave one (ADR 0072).
- **A feed of everything that happened.** Rejected for now: it does not reach a person who is away. What happened since they left may later grow out of Today's Done, which already starts there.
- **A command the person sets, run for each event** (the sketch in #192), with ntfy for a phone. Not first: it needs another app, its text passes through a third party that can read it, and on ntfy's public server anyone who guesses the topic's name can too. It works without Tailscale and with any service, so it may come later beside this.
- **Only the Nightjar App, so that GitHub does the notifying.** Rejected as the one way: it does not cover Azure DevOps, or a run that has stopped.
- **A push service that Nightjar's project runs.** Rejected: Nightjar has no server (ADR 0051), and the browsers' own services need none.

## Consequences

- A phone gets this only over HTTPS, which means `nightjar ui --allow-host` behind the person's private network (ADR 0031). An iPhone also needs iOS 16.4 or later, and the page added to its Home Screen.
- Receiving needs no private network. Opening the page from a Notification does, and needs `nightjar ui` running.
- A machine that is asleep or off sends nothing.
- A Notification the person has dealt with elsewhere stays until they dismiss it: Safari allows no silent push that could take it away.
- Turning a device on is a write to the page, held to the same `Host` and `Origin` checks as the others. The page has no sign-in, so whoever the private network lets through could add a device and read Feature titles from then on. The list of devices is where the person sees it.
- The address a browser gives is one Nightjar then posts to, so Nightjar must check it before it keeps it.
