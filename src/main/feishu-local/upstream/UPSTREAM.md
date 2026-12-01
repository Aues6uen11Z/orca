# OpenClaw Lark card components

Source: https://github.com/larksuite/openclaw-lark/tree/dde0be3680d6fd5443cab426c8f4b3216266346a

Pinned commit: dde0be3680d6fd5443cab426c8f4b3216266346a
License: MIT; copyright and license retained in LICENSE.

Imported components:

- src/card/flush-controller.ts: scheduling primitive, local constants import and repository formatting.
- src/card/reply-dispatcher-types.ts: throttle constants.

Orca adaptations: typed injected transport, no OpenClaw runtime imports. Rendering and event projection remain separate; tool steps are no longer rendered. CardKit requests follow src/card/cardkit.ts over Orca's authenticated SDK transport.

Keep this pin when merging upstream updates; compare the named functions and rerun persistence, event-scope and streaming acceptance checks.
