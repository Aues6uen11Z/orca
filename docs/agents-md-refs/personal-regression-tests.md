# Personal fork regression tests

Run both commands on the merged tree after integrating official upstream. Use seeded data, disposable profiles and background test processes.

```sh
ORCA_BACKGROUND_LAUNCH=1 pnpm test:personal:contracts
ORCA_BACKGROUND_LAUNCH=1 pnpm test:personal:fixtures
```

The fixture suite uses a headless Chromium. On a fresh Linux runner, install it with `pnpm exec playwright install --with-deps chromium`.

The [personal release workflow](../../.github/workflows/personal-orcad-template.yml) runs both suites on pull requests to `main` and before it stamps the template and builds the release. Mac and Windows builds also run the browser fixtures before packaging, followed by their existing artifact and signature checks.

| Fork feature                  | Behavior exercised                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trae chat and bots            | Scripted provider sessions cover launch, approvals, cancellation, side questions during a running turn, model options, history and bot launch. The browser fixture covers metadata and Standard / Max through the composer model menu.                                                                                                                                                  |
| Doubao CLI                    | Cloud history preserves session IDs, transcript text and workspace scope. Tests also exercise the registered model catalog, ACP permissions and the private CLI caller file.                                                                                                                                                                                                            |
| Feishu / Lark                 | Tests cover pairing and authority, topic and message routing, reaction-only running turns with separate final replies that quote the triggering message, scoped private/group access, bot-specific lark-cli authorization, commands, default model persistence, attachments, card delivery and recovery, group conversation modes, existing-app setup links and system-browser opening. |
| Bot Home Chat                 | Tests cover per-person Home Chat resets and recognizing the Orca `/new` command.                                                                                                                                                                                                                                                                                                        |
| Running turn process          | Transcript projection folds running work, retains the reply, and draws work again once expanded.                                                                                                                                                                                                                                                                                        |
| Personal updates and releases | Tests cover update-feed and release-notes link isolation, chat-aware managed-server updates and legacy handoff confirmation, personal file-key credential storage, and template version and digest stamping. The release workflow verifies signed artifacts on their target OS.                                                                                                         |

For a new fork feature, add a behavior assertion at the layer that owns the result and include its test in the personal suites. When resolving an upstream conflict, keep the behavior assertions and update the fixture or test inputs for the merged interfaces.
