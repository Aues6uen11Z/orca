# Personal Distribution

`fork/personal` is a self-managed Orca distribution. `origin/main` remains an upstream mirror, and feature branches remain suitable for focused pull requests.

## Sync upstream

```bash
git fetch upstream main
git switch fork/personal
git merge --no-ff upstream/main
pnpm install:release
pnpm -C mobile install --frozen-lockfile
ORCA_CODE_QUALITY_BASE=upstream/main pnpm check:changed --base=upstream/main --maxWorkers=2 --timeout=12
```

Merge instead of rebasing the published branch. Keep `rerere.enabled=true` and `merge.conflictStyle=zdiff3` in this checkout so recurring conflict resolutions remain reusable.

## Personal integrations

- Trae supports native chat and Bots through its dedicated app-server adapter.
- Workspace code navigation uses upstream PR #53616. **Go Navigation** in **Settings → Plugins** adds definitions, references and implementations through the execution host's `gopls`; enable it once, then use Cmd/Ctrl-click, F12 or Shift+F12 in `.go` files. Install Go and `gopls` on each host where Go projects live. Paired orcad needs this build too. Initial scope is project files; standard-library and module-cache targets outside the workspace are excluded.
- Feishu owner DMs use the connector from upstream PR #47398. Group topics, streaming cards, choices, approvals and Worker state use the extensions from #49809, reconciled with the current upstream runtime.

For the extended Feishu flow, choose **Local CLI** in **Bots → Connectors → Feishu**. Install and configure the official `lark-cli` on the host running the Bot, select its Feishu profile, then send the pairing code in a DM from your own account. Enable long connections, message reception and card-action events in the Feishu app; publish the necessary app permissions. Add group participants through **Who can ask** and mention the Bot to start a group topic.

**App credentials** is the owner-DM baseline: it does not include the CLI transport's group, interactive card or Worker-state extensions. The host running the Bot must remain online. Local and paired-server Workers use native runtime records and waiting-state bounds. Lost contact retains the waiting state under the native timeout; completion reports require a verified start receipt. International Lark and a live Feishu account have not been verified in this personal integration.

## Build the remote runtime template

Pushing a verified `fork/personal` commit runs `personal-orcad-template.yml`. It reuses Orca's qualified template workflow to build, test, and merge every supported managed-server target, then uploads `personal-orcad-template`.

Download the artifact from the successful run for the exact commit:

```bash
gh run list --repo Aues6uen11Z/orca --workflow personal-orcad-template.yml --branch fork/personal --limit 5
gh run download RUN_ID --repo Aues6uen11Z/orca --name personal-orcad-template --dir out/orcad-template
```

The artifact includes `.personal-source-commit`. Packaging refuses a missing or stale template so a desktop build cannot silently ship without its matching remote runtime.

## Build macOS

Install dependencies before the first build or after lockfile changes:

```bash
pnpm install --frozen-lockfile
pnpm -C mobile install --frozen-lockfile
pnpm build:personal:mac
```

The package builds the architectures configured by the upstream macOS distribution, receives a `personal` version suffix, and keeps automatic and manual checks away from the official Orca update feed. Update it by installing a newer personal build.

## Verify and roll back

Before making a build the daily driver:

- open local and paired Linux workspaces;
- create, resume, fork, and rewind Trae chats;
- verify model, effort, Standard/Max, queue, approvals, recap, goals, and child work;
- restart both the desktop and the managed remote runtime;
- keep the previous installer and back up local and remote Orca state.

Do not let an official desktop build and a personal build alternately manage the same remote runtime. Use the personal build as the sole owner, or isolate their remote data roots.
