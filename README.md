# dsh-token-atlas

A DeepSeek Harness (DSH) plugin that reports a whole workspace's token usage
as a right-click **Properties** dialog in the left sidebar — the project-level
ledger DSH does not ship.

## What you get

Right-click a workspace row in the sidebar and choose **Token stats…**:

- sessions, turns, steps and tool-call counts for that workspace only;
- cumulative tokens with the four provider buckets and the cache hit rate;
- average tokens per conversation, per turn and per step;
- model wall time and tool wall time;
- a per-conversation token ranking (sortable by tokens, steps or calls);
- subagent sessions as a separate category, still included in the total.

Every conversation row also carries a compact cumulative token badge.

## Install

```sh
dsh plugin --profile web add link:/path/to/dsh-token-atlas
```

or **Plugins → Add plugin** with this directory. Restart DSH once so the Host
module loads, then refresh the page.

## How it reads data

Workspace membership comes from the workspace registry, token and step figures
from the `tokenUsage` and `sessionStats` session projections (live for attached
sessions, persisted cache for cold ones), and tool-call counts from committed
`tool/call` events read through the persistence service. The plugin never
writes session data, never reads message content and makes no network requests.

## Documentation

- [Plugin detail](docs/DETAIL.md) — metrics, definitions, limits, configuration
- [Design notes](docs/PLAN.md) — architecture, data contract, implementation plan
- [Research](docs/RESEARCH.md) — existing DSH token plugins and the gap this fills
- [中文说明](README.zh.md)

## Development

```sh
npm test        # builds the client bundle, then runs node:test
npm run check   # syntax check of both halves
npm run build   # regenerate dist/client.js after changing src/client/
```

The browser half is split by responsibility under `src/client/` and ships as
the single `dist/client.js` bundle; the built artifact is committed, so
installing the package needs no build step.
