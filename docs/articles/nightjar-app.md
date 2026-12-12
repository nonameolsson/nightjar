# The Nightjar App

Without setup, Nightjar makes every GitHub call through your own `gh` login, so its comments, labels and draft pull requests are yours. GitHub does not notify you of your own acts, and you cannot approve a pull request you opened. A **Nightjar App** fixes that: it is a GitHub App that you or your organization own, and Nightjar acts through it instead of your login.

With the App set up, every GitHub read and write of a run goes through it: the Tracker, the Code host, `nightjar ui` and `nightjar intake`. Nightjar uses a short-lived token for each repo, never your login. Without it, nothing changes. The App is for GitHub only; Azure DevOps is unchanged.

## What changes on GitHub

- Comments, labels and drafts read as the App's bot, such as `nightjar-ann[bot]`, not as you. Each comment still ends with Nightjar's footer.
- Your own comments and reviews on a draft now count as a person engaging, as anyone else's do, so Publish and the Pull-check fix leave that draft to you. Nightjar's are the bot's.
- You can approve the bot's draft, and your request for changes on it starts a Feedback round, as another trusted reviewer's does.
- GitHub notifies you, as the bot's acts are not yours. Nightjar asks you for a review when it opens a draft, and asks again when Publish takes the draft out of draft, which GitHub shows in your inbox and on GitHub Mobile. The comment it posts when a Feature waits on you opens with an `@` mention of you. The Status note never mentions anyone, as GitHub does not notify of an edit. A refused review request is said in the run's output and written to the Feature's Logbook, and the build goes on. Without the App, Nightjar acts as you and does neither: GitHub refuses a review request to a pull request's author.
- A Feature whose Status note Nightjar wrote as you before the App keeps its history. The App finds that note by its hidden marker and the footer, posts a note of its own that carries over its Earlier runs, and never edits yours. Each later write edits the App's note.
- You still give the Go: assign the Feature to yourself and add `factory-go` ([The Go](the-go.md)). GitHub cannot assign an issue to an App.
- A run still builds one person's Features: `assignee` in your `config.json` ([Your own settings](settings.md)). With the App it is needed, as the bot is no person.
- Trust is unchanged: people with write access, or your `trusted` list. The App is never trusted as a person.
- Your commits keep your git name and signing key. The push goes through the App ([How the push signs in](#how-the-push-signs-in)).
- Your browser and Nightjar no longer share one rate limit.

## Set it up on your laptop

1. On GitHub, open **Settings → Developer settings → GitHub Apps → New GitHub App**.
2. Name it, such as `nightjar-<your login>`. Any homepage URL will do. Under **Webhook**, clear **Active**.
3. Under **Repository permissions**, set **Contents**, **Issues** and **Pull requests** to **Read and write**. **Metadata** is read-only, and GitHub sets it for you. Leave every other permission at **No access**.
4. Under **Where can this GitHub App be installed?**, choose **Only on this account**, then **Create GitHub App**.
5. Note the **App ID** at the top of its page. Under **Private keys**, choose **Generate a private key**: GitHub downloads a `.pem` file.
6. Move the key to your Nightjar config folder, and make it readable only by you:

   ```sh
   mv ~/Downloads/nightjar-*.private-key.pem ~/.config/nightjar/app.pem
   chmod 600 ~/.config/nightjar/app.pem
   ```

7. On the App's page, choose **Install App**, pick your account, and choose the repos Nightjar builds in.
8. Add the App and yourself to `~/.config/nightjar/config.json`, with the key's absolute path:

   ```json
   {
   	"assignee": "ann",
   	"app": { "id": 123456, "keyFile": "/Users/ann/.config/nightjar/app.pem" }
   }
   ```

9. Run `nightjar doctor`. Its App lines are below.

The App's ID and key never go in `factory.json` or the repo, so everyone who clones the repo keeps their own setup.

## Set it up on a company server

An organization makes one App for its server, so the whole company reads as one bot:

1. Open the organization's **Settings → Developer settings → GitHub Apps → New GitHub App**, and set it up as in steps 2 to 5 above.
2. Save the private key on the server, readable only by the user that runs Nightjar (`chmod 600`).
3. Install the App on the organization's repos that Nightjar builds in.
4. Give the service's environment the App:

   ```sh
   NIGHTJAR_APP_ID=123456
   NIGHTJAR_APP_KEY_FILE=/srv/nightjar/app.pem
   ```

   These two win over `config.json`'s `app`, and go as a pair: one without the other is a fault that names the missing one. The service's `config.json` still needs `assignee`, the person whose Features the server builds.
5. Run `nightjar doctor` as that user.

The server's commits use the git identity and signing key the server is given.

## How the push signs in

With the App set up, the push of a Feature's branch, and of the screenshots Nightjar shows in its draft, signs in with the repo's installation token, not with git's own credentials:

- The push goes to `https://github.com/<owner>/<repo>.git`, whatever `origin` is. An `origin` that is an SSH remote would ignore the token and push with your SSH key.
- The token rides in git's environment as an `http.https://github.com/.extraHeader` for `github.com` alone, as Nightjar's Azure Repos push does for Azure DevOps. It is never written into a remote URL or a git config file, so no file in the checkout, the worktree or `~/.gitconfig` holds it.
- No credential helper runs for the push. If GitHub refuses the token, git cannot ask your login instead.
- A refused token fails the push, and says that GitHub refused the App's token, and that the App needs to be installed on the repo with write access to its contents. Nightjar does not push again as you.
- With no App, the push is as it was: `git push -u origin` with the credentials git has on the machine.

The token comes from the same source as every other call, so one that cannot be had stops the build as a passing fault, as [below](#when-a-token-cannot-be-had).

## What doctor checks

With an App set up, `doctor` adds these lines, and a run refuses to start while any of them fails:

| Line | What it says |
| --- | --- |
| `Nightjar App` | The App's ID, and where it was set: `config.json` or the two variables |
| `App key` | The key file is there, holds a private key, and only you can read it |
| `App login` | The bot Nightjar acts as, and whose Features it builds |
| `App installation` | The App is installed on each repo the run reaches; it fails a repo without it, with the link to install it |
| `App token` | GitHub gave a token for each repo, and until when |

The `Tracker` line then says `the Nightjar App as nightjar-ann[bot] on acme/widgets`.

## When a token cannot be had

Nightjar never falls back to your `gh` login while the App is set up. At the start, a run refuses and says why: the key is missing or unreadable, the App is not installed on the repo, or GitHub refused. In the middle of a run, a token GitHub refuses stops the build as a passing fault: the Go goes back on, and the run tries the Feature again later, by which time the App may work again ([Troubleshooting](troubleshooting.md)).

Each token lasts an hour, and Nightjar renews it ten minutes before it expires, so a long build never uses an old one.

Next: [Workflows](workflows.md)
