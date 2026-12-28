# Nightjar acts on GitHub through a Nightjar App

Nightjar made every GitHub call through the person's own `gh` login. Its comments, reviews, labels and draft pull requests were therefore the person's own. GitHub does not notify a person of their own actions, so a draft or a Waiting on you comment never reached their inbox. A pull request's author cannot approve it or request changes on it, so a person alone could not approve Nightjar's draft where the repo requires a review, nor start a Feedback round with a request for changes. `personEngaged` could not see the person's own comments (ADR 0004), and only the footer told Nightjar's words from theirs. The person's browser and Nightjar also shared one secondary rate limit.

So Nightjar may act through a **Nightjar App**: a GitHub App owned by the person or by their organization.

- **One App per owner, made from a manifest.** The owner is a person, or an organization (`nightjar app --org <org>`), as for a company server. `nightjar app` opens a local page that sends GitHub the App's manifest, saves the private key it gets back, writes the App to the config of the machine that runs Nightjar, and sends the owner to install the App. `nightjar init` offers it. On a laptop that config is the person's own `config.json`; on a server it is the service's config or its environment (`NIGHTJAR_APP_ID`, `NIGHTJAR_APP_KEY_FILE`). The key is a file only that machine's user can read; it is never in `factory.json` or the repo. One App serves all the owner's repos (ADR 0022): Nightjar finds the App's installation for each repo, and `doctor` fails a repo where the App is not installed.
- **Opt-in.** Without a Nightjar App, Nightjar acts through `gh` as before. Azure DevOps is unchanged.
- **Every GitHub call goes through it.** With the App set up, every GitHub read and write, on the Tracker and the Code host, the push and `nightjar ui` included, uses a short-lived installation token. Nothing falls back to the person's login: a token Nightjar cannot get refuses the start, and mid-run it is a passing fault that pauses the run (ADR 0038). `doctor` names what is wrong.
- **The person stays the owner of the run.** GitHub cannot assign an issue to an App, so the Go is unchanged (ADR 0003): the person assigns themselves and adds the Go, and a run still builds one person's Features (`assignee`). Building many people's Features on one server is #376's question, not this one. Trust is unchanged: write access, or `trusted`. The App is never a person.
- **Commits keep the machine's git identity.** Nightjar commits with git's own config and pushes through the App. On a laptop that is the person, with their signing key. On a server it is the identity and key the server is given, which may be the App's noreply address; where the repo requires signed commits, `doctor` checks the key.
- **Nightjar's words are the App's.** `personEngaged` counts every login but the App's, the person's own included, save a review by GitHub's code scanning ([ADR 0004](0004-nightjar-fixes-pull-checks-until-a-person-engages.md)). Every comment still ends with the footer, which still identifies Nightjar's words without an App.
- **It asks the person.** When the draft opens, and again when Nightjar publishes it (ADR 0006), Nightjar requests the owner's review. The comment Nightjar posts when a Feature waits on its owner opens with an @mention of them; the Status note, which is edited in place, does not.
- **The Status note carries over.** Once the App is on, Nightjar still accepts as its Status note one written by the owner that carries the note's marker and the footer. The App then posts the note and keeps the old one's Earlier runs, so a Feature still has one note (ADR 0012). The App never edits what the person wrote.
- **The least permissions.** The manifest asks for read and write on issues, pull requests and contents, and for read on checks, commit statuses and Actions, which the Pull-check pass reads, and nothing else. Check runs (#1129) and webhooks (#1128) add their permissions when they land, and GitHub asks the person to approve the change.

## Considered Options

- **A second GitHub account for Nightjar (a machine user signed in to `gh` through `GH_TOKEN`).** Kept as a way that may already work, not the supported one: it needs a second account and email address, costs a seat on a private organization, and cannot create check runs.
- **One published Nightjar App for everyone.** Rejected: its private key would have to live on a server the project runs, and Nightjar has none. Every user would also share one key. An organization's own App gives a company the same single bot.
- **Only the Code host through the App, with the Tracker on the person's login.** Rejected: Nightjar's Status notes and comments on issues would stay the person's, and the two logins would share the rate limit again.
- **Fall back to `gh` when the App fails.** Rejected: some of Nightjar's words would then be the person's again, and `personEngaged` would misread them.
- **The App always authors the commits.** Rejected: on a laptop, signed-commit rules would need a key for the App, and the person already has one. Nothing reads a commit's author: the Measures go by the `Factory-` trailers. A server may still commit as the App, through its git config.

## Consequences

- A person's own comment or review on a draft now counts as engaging, and stops the Pull-check fix and Publish there, as ADR 0004 meant.
- A person can approve Nightjar's pull requests, and gets GitHub's notifications for its drafts and for the moments it waits on them.
- Each Nightjar App's name is unique on GitHub: an organization's reads as one bot for the whole company, a person's as their own (`nightjar-<login>[bot]`).
