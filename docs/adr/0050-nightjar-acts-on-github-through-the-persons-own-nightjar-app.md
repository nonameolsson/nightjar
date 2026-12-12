# Nightjar acts on GitHub through the person's own Nightjar App

Nightjar made every GitHub call through the person's own `gh` login. Its comments, reviews, labels and draft pull requests were therefore the person's own. GitHub does not notify a person of their own actions, so a draft or a Waiting on you comment never reached their inbox. A pull request's author cannot approve it or request changes on it, so a person alone could not approve Nightjar's draft where the repo requires a review, nor start a Feedback round with a request for changes. `personEngaged` could not see the person's own comments (ADR 0004), and only the footer told Nightjar's words from theirs. The person's browser and Nightjar also shared one secondary rate limit.

So a person may give Nightjar a **Nightjar App**: a GitHub App of their own that Nightjar acts through.

- **One App per person, made from a manifest.** `nightjar app` opens a local page that sends GitHub the App's manifest, saves the private key it gets back, writes the App to the person's own `config.json`, and sends the person to install the App. `nightjar init` offers it. The key stays a file only the person can read; it is never in `factory.json` or the repo. One App serves all of the person's repos (ADR 0022): Nightjar finds the App's installation for each repo, and `doctor` fails a repo where the App is not installed.
- **Opt-in.** Without a Nightjar App, Nightjar acts through `gh` as before. Azure DevOps is unchanged.
- **Every GitHub call goes through it.** With the App set up, every GitHub read and write, on the Tracker and the Code host, the push and `nightjar ui` included, uses a short-lived installation token. Nothing falls back to the person's login: a token Nightjar cannot get refuses the start, and mid-run it is a passing fault that pauses the run (ADR 0038). `doctor` names what is wrong.
- **The person stays the owner.** GitHub cannot assign an issue to an App, so the Go is unchanged (ADR 0003): the person assigns themselves and adds the Go. Commits keep the person's git identity and signing key; the App only pushes them. Trust is unchanged: write access, or `trusted`. The App is never a person.
- **Nightjar's words are the App's.** `personEngaged` counts every login but the App's, the person's own included. Every comment still ends with the footer, which still identifies Nightjar's words without an App.
- **It asks the person.** When the draft opens, and again when Nightjar publishes it (ADR 0006), Nightjar requests the owner's review. The comment Nightjar posts when a Feature waits on its owner opens with an @mention of them; the Status note, which is edited in place, does not.
- **The Status note carries over.** Once the App is on, Nightjar still accepts as its Status note one written by the owner that carries the note's marker and the footer. The App then posts the note and keeps the old one's Earlier runs, so a Feature still has one note (ADR 0012). The App never edits what the person wrote.
- **The least permissions.** The manifest asks for read and write on issues, pull requests and contents, and nothing else. Check runs (#1129) and webhooks (#1128) add their permissions when they land, and GitHub asks the person to approve the change.

## Considered Options

- **A second GitHub account for Nightjar (a machine user signed in to `gh` through `GH_TOKEN`).** Kept as a way that may already work, not the supported one: it needs a second account and email address, costs a seat on a private organization, and cannot create check runs.
- **One published Nightjar App for everyone.** Rejected: its private key would have to live on a server Nightjar runs, and a local tool has none. Every person would also share one key.
- **Only the Code host through the App, with the Tracker on the person's login.** Rejected: Nightjar's Status notes and comments on issues would stay the person's, and the two logins would share the rate limit again.
- **Fall back to `gh` when the App fails.** Rejected: some of Nightjar's words would then be the person's again, and `personEngaged` would misread them.
- **The App authors the commits.** Rejected: signed-commit rules would need the App's own key. Nothing reads a commit's author: the Measures go by the `Factory-` trailers.

## Consequences

- A person's own comment or review on a draft now counts as engaging, and stops the Pull-check fix and Publish there, as ADR 0004 meant.
- A person can approve Nightjar's pull requests, and gets GitHub's notifications for its drafts and for the moments it waits on them.
- Each Nightjar App's name is unique on GitHub, so its comments read as the person's App (`nightjar-<login>[bot]`), not one shared Nightjar.
