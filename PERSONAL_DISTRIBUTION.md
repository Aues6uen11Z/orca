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

Run local checks with the Node version in `src/shared/node-runtime/node-runtime-pin.ts`, matching the shipped runtime. On Apple Silicon, `node config/scripts/orcad-distribution/prebuilds/pinned-node-downloads.mjs darwin-arm64` prints the verified executable; put its directory first in `PATH` for the check process.

Give test/check child processes an empty global Git configuration and remove session-injected `GIT_CONFIG_PARAMETERS`, `GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_*` and `GIT_CONFIG_VALUE_*`, so synthetic Git repositories use their fixture configuration. Real commits and pushes keep the session's normal Git configuration and hooks.

## Personal integrations

- Trae supports native chat and Bots through its dedicated app-server adapter.
- Workspace code navigation uses upstream PR #53616. **Go Navigation** in **Settings → Plugins** adds definitions, references and implementations through the execution host's `gopls`; enable it once, then use Cmd/Ctrl-click, F12 or Shift+F12 in `.go` files. Install Go and `gopls` on each host where Go projects live. Paired orcad needs this build too. Initial scope is project files; standard-library and module-cache targets outside the workspace are excluded.
- **Python Navigation** does the same for `.py` and `.pyi` files through the execution host's `pyright-langserver` (`npm i -g pyright`). Pyright reads a `pyrightconfig.json` in the workspace root when present; otherwise Orca points it at the workspace's `.venv`, `venv` or `env` interpreter, or the activated `VIRTUAL_ENV` / `CONDA_PREFIX`. Hover shows type information and documentation for Go and Python alike; Option+Cmd+Left/Right (Alt+Left/Right elsewhere) steps back and forward through code jumps.
- Feishu uses a single SDK transport: owner DMs from upstream PR #47398, with group topics, streaming cards, choices, approvals and Worker state from #49809 moved onto it. The lark-cli transport is removed.

In **Bots → Connectors → Feishu**, click **Create Feishu app** and scan the QR code with Feishu. The SDK's device flow creates the app (or lets you pick an existing one), preselects the permissions, the Receive message event and the card action callback, and hands the credentials to the host without showing them. Then send the pairing code in a DM from your own account. If the tenant ignores the preselected add-ons, enable long connections, message reception and card-action events in the developer console and publish a version. An accepted message gets a `Get` reaction that is removed once the reply card is posted; grant `im:message.reactions:write_only` or the marker is skipped. Add group participants through **Who can ask** and mention the Bot to start a group topic. In a topic that has already started, `/model` lists or switches the session's model and `/status` reports the model, context usage and Trae queue position; both are answered in place without waking the agent. The host running the Bot must remain online. Local and paired-server Workers use native runtime records and waiting-state bounds. Lost contact retains the waiting state under the native timeout; completion reports require a verified start receipt. International Lark and a live Feishu account have not been verified in this personal integration.

## Build the remote runtime template

Pushing a verified `fork/personal` commit runs `personal-orcad-template.yml`. It reuses Orca's qualified template workflow with the personal target profile: Mac ARM (`darwin-arm64`) and Linux x64 (`linux-x64-glibc`). Mac ARM persistence and the Linux x64 glibc-floor lane qualify the exact shipped slots; Windows, Mac Intel, Linux ARM, musl and glibc 2.17 lanes are skipped. Template assembly and packaged-file verification require exactly these two targets. The cache key separates personal and full-platform templates. The upstream workflow's default profile keeps every platform.

Download the artifact from the successful run for the exact commit:

```bash
gh run list --repo Aues6uen11Z/orca --workflow personal-orcad-template.yml --branch fork/personal --limit 5
gh run download RUN_ID --repo Aues6uen11Z/orca --name personal-orcad-template --dir out/orcad-template
```

The artifact includes `.personal-source-commit`. Packaging refuses a missing or stale template so a desktop build cannot silently ship without its matching remote runtime.

The same run then builds the signed macOS app: a macOS job downloads the stamped template, imports the self-signed `Orca Personal` identity from the `CSC_LINK`, `CSC_KEY_PASSWORD` and `CSC_NAME` secrets into a temporary keychain, runs `build:personal:mac`, and uploads the arm64 dmg, mac zip, its blockmap and `latest-mac.yml`. The Windows job builds the signed x64 installer with the owner certificate. The publish job then publishes `personal-<commit>` as the fork's latest GitHub Release with the arm64 dmg, mac zip and its blockmap and `latest-mac.yml`, the Windows setup exe and its blockmap, `stable.yml` and the signing certificate. Only the three newest personal releases are kept. The macOS app is built for Apple Silicon only; the x64 slice's packaged terminal probe needs Rosetta and does not finish on the CI runner.

## Update in the app

A personal build's version (`2.0.0-personal.<timestamp>.<commit>`) never matches an official release tag, so its updater reads `latest-mac.yml` or `stable.yml` from the fork's latest Release instead of the official repositories. **Check for Updates** offers the newest CI build, and the install keeps working across rebuilds because every build is signed with the same identity; macOS keeps the Accessibility and Screen Recording grants for that identity. The first install still needs Gatekeeper's right-click Open, since the certificate is self-signed and not notarized.

The publish gate verifies the app, Computer Use helper and Agents helper against the pinned `Orca Personal` certificate requirement. It rejects ad hoc `cdhash` requirements and unexpected signing certificates. macOS grants left over from an older ad hoc helper must be reapproved once for `/Applications/Orca.app/Contents/Resources/Orca Computer Use.app`; subsequent signed builds keep that helper's designated requirement. Keep the signing certificate and private key stable in CI. Certificate rotation requires an explicit pin change and new local privacy approvals.

On macOS 26, Accessibility is attributed to the nested Computer Use helper, while Screen Recording is attributed to the containing Orca app. Approve the helper under Accessibility and `/Applications/Orca.app` under Screen & System Audio Recording. An enabled Computer Use entry alone does not grant Screen Recording to Orca. The permission assistant uses the matching app as its drag target, and resetting Computer Use permissions also clears the containing app's Screen Recording record.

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
