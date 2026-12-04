# Workspace token atlas

A DeepSeek Harness plugin that reports one workspace's token usage as a
right-click **Properties** dialog in the left sidebar. Every figure is limited
to the workspace you opened: conversations from other workspaces are never
mixed in.

## Where it appears

- **Sidebar → right-click a workspace → Token stats…** opens the Properties
  dialog. The same action is reachable from the row's `…` menu.
- **Sidebar conversation rows** carry a compact cumulative token badge
  (`12.3K`, `4.6M`). The badge hides itself below 1,000 tokens.
- **Copy summary** in the dialog header copies the whole report to the
  clipboard as Markdown: workspace and path, report time, the summary grid,
  bucket composition with shares, averages, main/subagent subtotals, the
  conversation ranking (in the order currently displayed), the subagent list
  and any notes. Figures are exact and grouped, not compact, so the pasted
  text can be compared and archived. If the async Clipboard API is
  unavailable the button falls back to a selection copy and reports failure
  when both routes are denied.

The dialog is a properties sheet, not a dashboard: a fixed header with the
workspace title and path, a summary grid, the token composition, averages, and
two lists.

## What it reports

| Figure | Meaning |
|---|---|
| Sessions | Conversations in this workspace that recorded any usage. Blank conversations are ignored. |
| Turns | `sessionStats.turns` summed: turns carrying at least one closed step. |
| Steps | `sessionStats.steps` summed: closed `step/end` events, including completed, failed and cancelled steps. |
| Tool calls | Committed `tool/call` events counted from the session log. Failed and rejected calls count too. While an old log is still being read the cell shows a trailing `+`. |
| Total tokens | Uncached input + output + cache read + cache write, summed over every session in the workspace. |
| Buckets | The four provider buckets, rendered as one composition bar with exact numbers in the legend. |
| Cache hit | `cacheRead / (uncachedInput + cacheRead + cacheWrite)`; an em dash when the workspace has no billed input. |
| Averages | Total tokens per conversation, per turn, and per step. |
| Model time / Tool time | `sessionStats.llmMs` and `sessionStats.toolMs` summed. |
| Conversation ranking | Each conversation's tokens, share of the workspace total, turns, steps, tool calls and last activity. Sort by tokens, steps, or calls. |
| Conversations subtotal | Tokens used by the workspace's own conversations, shown separately from the subagent subtotal. |
| Subagents | Subagent sessions are listed as a separate category with the workspace conversation they were delegated from. The workspace total includes them. |

## How the numbers are produced

- Workspace membership and archive state come from the workspace registry.
- `tokenUsage`, `sessionStats` and `title` come from the session projections:
  the live projection registry for attached sessions, the persisted projection
  cache for cold ones.
- Tool-call counts are read from committed session logs through the
  persistence service. The index keeps an in-memory result per session
  revision and a durable watermark cache at
  `$DSH_HOME/token-atlas/toolcalls.json`, so unchanged sessions are never
  re-read.
- The dialog polls every 3 seconds while it is open and the page is visible.

Nothing is written to session logs. The plugin makes no network requests and
reads no message content.

## Limits

- A cold session's projection can trail its live log by one checkpoint write.
  The dialog prints the report's timestamp, and opening the dialog again
  refreshes it.
- The first open of an old workspace may need a moment for tool-call counting.
  Token, turn and step figures appear immediately; the call count fills in and
  the dialog keeps polling.
- A session whose projection is unavailable is skipped and listed under
  **Notes**; one broken session never fails the whole report.
- Cost estimation and CSV export are out of scope. A human-readable Markdown
  snapshot is available through **Copy summary**.

## Configuration

The bundle row accepts three optional tunables (defaults in parentheses):

| Key | Meaning |
|---|---|
| `scanConcurrency` (3) | Simultaneous session-log reads while counting tool calls. |
| `scanBudgetMs` (1200) | Longest a dialog request waits for missing tool-call counts before returning partial data. |
| `toolCallTimeoutMs` (8000) | Per-session scan deadline; a timed-out session is retried after a cooldown. |

Example `cordis.patch.yml` row:

```yaml
- id: token-atlas
  name: dsh-token-atlas
  config:
    scanConcurrency: 3
    scanBudgetMs: 1200
```

## Install

```sh
dsh plugin --profile web add link:/path/to/dsh-token-atlas
```

or use **Plugins → Add plugin** with the package directory. Restart DSH after
the first install so the Host module is loaded; a browser refresh then loads
the sidebar dialog.
