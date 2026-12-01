+# Personal Distribution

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

## Build the remote runtime template

Pushing a verified `fork/personal` commit runs `personal-orcad-template.yml` on Linux. The workflow builds the mobile web bundle and a `linux-x64-glibc` managed-server template, then uploads `personal-orcad-template-linux-x64`.

Download the artifact from the successful run for the exact commit:

```bash
gh run list --repo Aues6uen11Z/orca --workflow personal-orcad-template.yml --branch fork/personal --limit 5
gh run download RUN_ID --repo Aues6uen11Z/orca --name personal-orcad-template-linux-x64 --dir out/orcad-template
```

The artifact includes `.personal-source-commit`. Packaging refuses a missing or stale template so a desktop build cannot silently ship without its matching remote runtime.

## Build macOS

Install all target dependencies before the first build or after lockfile changes:

```bash
pnpm install:release
pnpm -C mobile install --frozen-lockfile
pnpm build:personal:mac
```

The package receives a `personal` version suffix and keeps automatic and manual checks away from the official Orca update feed. Update it by installing a newer personal build.

## Verify and roll back

Before making a build the daily driver:

- open local and paired Linux workspaces;
- create, resume, fork, and rewind Trae chats;
- verify model, effort, Standard/Max, queue, approvals, recap, goals, and child work;
- restart both the desktop and the managed remote runtime;
- keep the previous installer and back up local and remote Orca state.

Do not let an official desktop build and a personal build alternately manage the same remote runtime. Use the personal build as the sole owner, or isolate their remote data roots.
