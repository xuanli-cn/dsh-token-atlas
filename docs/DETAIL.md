# Workspace token atlas

A DeepSeek Harness plugin that reports a whole workspace's token usage as a
right-click **Properties** dialog in the sidebar.

> Status: early implementation. This document is filled in as each capability
> lands; only behavior listed here is implemented.

## What it shows

Right-click a workspace row in the left sidebar and choose **Token stats…**.
The dialog reports, for that workspace only:

- sessions, turns, steps, and tool-call counts;
- cumulative tokens with the four provider buckets (uncached input, output,
  cache read, cache write) and the cache hit rate;
- average tokens per conversation, per turn, and per step;
- model wall time and tool wall time;
- a per-conversation token ranking;
- subagent sessions as a separate category.

Each session row in the sidebar also carries a cumulative token badge.

## Data sources

- Workspace membership: `workspaceRegistry`.
- Tokens: the `tokenUsage` session projection.
- Turns, steps and wall times: the `sessionStats` session projection.
- Titles: the `title` session projection.
- Tool calls: replay of committed `tool/call` events through
  `sessionPersistence`, counted once per session revision.

Live sessions are read from the live projection registry; cold sessions from
the persisted projection cache. Nothing is written to session logs.

## Limits

- Tool-call counts read the session log once per changed revision. The first
  open of an old workspace can take a moment; the dialog shows the other
  figures immediately and fills the call counts when ready.
- A cold session's token figures can trail the live log by one projection-cache
  checkpoint.
- Cost estimation is intentionally out of scope.
