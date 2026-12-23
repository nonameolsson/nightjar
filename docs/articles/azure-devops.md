# Your first Feature on Azure DevOps

Set up Nightjar in a repo on Azure Repos and watch it build one small Feature from Azure DevOps Boards. The build runs on your Claude plan.

## Before you start

- [Install](install.md) is done: [`nightjar --version`](reference/cli.md#nightjar---help) prints a version.
- You are in a git checkout whose `origin` is on Azure Repos, and `git fetch` works there.
- You may create work items in the project and push branches to the repo.
- You have a command that checks your repo, such as `npm test`, and it passes on a clean checkout.

## Steps

1. Sign in with the Azure CLI:

   ```bash
   az login
   ```

   No Azure CLI? Set a personal access token in `AZURE_DEVOPS_EXT_PAT` instead. The README lists [the scopes it needs](../../README.md#platforms-and-requirements).

2. Start the setup in your repo:

   ```bash
   cd ~/code/widgets
   nightjar init
   ```

3. **Confirm the setup.** `init` reads the organization, project and repo from `origin`, and the work item types from your project's process. In a Scrum project, a Feature is a Feature and a Ticket is a Product Backlog Item. The other processes are in [this table](init.md#an-azure-devops-origin). Check the summary and answer **yes**.

4. **Answer two more questions.** `init` offers a Nightjar section for your agent file, then the Nightjar skills. Either answer is fine.

5. **Type one sentence**, or press Enter to take the one `init` suggests. Then say yes to make the Feature. `init` creates one work item for it, with one child work item as its Ticket.

6. **Give the Go.** Open the link `init` prints. On the Feature, not on its child:
   - assign it to yourself;
   - add the tag [`factory-go`](reference/signals.md#factory-go). The tag does not exist yet, so type its name.

   `init` waits, and notices within a few seconds.

7. **Watch it build** in the terminal. A small Feature takes a few minutes.

8. **Open the draft pull request** on Azure Repos. `init` ends with its link.

9. **Commit the setup:**

   ```bash
   git add factory.json .gitignore AGENTS.md
   git commit -m "Set up Nightjar"
   ```

   Name `CLAUDE.md` instead if the section went there. Add `.claude/skills` if you took the skills.

## Boards for the work, GitHub for the code

With `origin` on GitHub, `init` suggests GitHub Issues. Answer **no** to its summary, then choose `azure-devops` as the Tracker and keep GitHub as the Code host. The `factory.json` you get looks like the first one in [Azure DevOps](configure.md#azure-devops).

## Next

- Write real work on Boards: [The Go on Azure DevOps Boards](the-go.md#on-azure-devops-boards).
- Build in every repo of the project with one run: [One run, many repos](many-repos.md#one-run-many-repos-azure-repos).
- Something stopped: [Troubleshooting](troubleshooting.md).
