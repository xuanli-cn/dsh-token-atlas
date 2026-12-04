import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSummary } from '../src/client/summary.js'
import { fill } from '../src/client/format.js'
import { EN, NS, ZH } from '../src/client/locale.js'

/** Bind a dictionary the way the locale service does. */
function translator(dict) {
  return (key, params) => {
    const template = dict[key] ?? key
    return params === undefined ? template : fill(template, params)
  }
}

const t = translator(EN)
const zh = translator(ZH)

/** One complete report, shaped exactly like the Host route's JSON. */
const report = {
  workspace: { id: 'w', title: 'ws', path: '/tmp/ws' },
  generatedAt: 1,
  includeArchived: false,
  pending: false,
  main: {
    sessions: 2, turns: 3, steps: 5, toolCalls: 9,
    tokens: { uncachedInputTokens: 30, outputTokens: 10, cacheReadTokens: 960, cacheWriteTokens: 0, totalTokens: 1000 },
    llmMs: 1000, toolMs: 500, cacheHitRate: 0.96,
    avgTokensPerSession: 500, avgTokensPerTurn: 333.3, avgTokensPerStep: 200,
  },
  subagents: {
    sessions: 1, turns: 1, steps: 1, toolCalls: 2,
    tokens: { uncachedInputTokens: 5, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 10 },
    llmMs: 10, toolMs: 5, cacheHitRate: 0.5,
    avgTokensPerSession: 10, avgTokensPerTurn: 10, avgTokensPerStep: 10,
  },
  total: {
    sessions: 3, turns: 4, steps: 6, toolCalls: 11,
    tokens: { uncachedInputTokens: 35, outputTokens: 15, cacheReadTokens: 960, cacheWriteTokens: 0, totalTokens: 1010 },
    llmMs: 1010, toolMs: 505, cacheHitRate: 0.96,
    avgTokensPerSession: 336.7, avgTokensPerTurn: 252.5, avgTokensPerStep: 168.3,
  },
  conversations: [
    { sessionId: 'a', title: 'Big chat', active: true, tokens: { totalTokens: 900 }, turns: 2, steps: 4, toolCalls: 6, share: 0.9, updatedAt: 10 },
    { sessionId: 'b', title: 'Small | chat', active: true, tokens: { totalTokens: 100 }, turns: 1, steps: 9, toolCalls: 3, share: 0.1, updatedAt: 20 },
    { sessionId: 'c', title: null, active: false, tokens: { totalTokens: 0 }, turns: 0, steps: 0, toolCalls: null, share: 0, updatedAt: null },
  ],
  subagentConversations: [
    { sessionId: 's', title: 'explorer', active: true, isSubagent: true, parentSessionId: 'a', tokens: { totalTokens: 10 }, turns: 1, steps: 1, toolCalls: 2, share: 1, updatedAt: 30 },
  ],
  warnings: ['projection missing for session x'],
}

test('the summary is a readable Markdown document with every section', () => {
  const text = buildSummary(report, t)

  assert.ok(text.startsWith('# Workspace token usage · ws\n'))
  assert.ok(text.includes('- Path: `/tmp/ws`'))
  assert.ok(text.includes('- Data as of '))
  assert.ok(text.includes('## Overview'))
  assert.ok(text.includes('| Sessions | 3 |'), 'overview counts main and subagent conversations')
  assert.ok(text.includes('| Tool calls | 11 |'))
  assert.ok(text.includes('| Model time | 1s |'))

  assert.ok(text.includes('## Total tokens'))
  assert.ok(text.includes('**1,010** · Cache hit 96.0%'))
  assert.ok(text.includes('| Uncached input | 35 | 3.5% |'))
  assert.ok(text.includes('| Output | 15 | 1.5% |'))
  assert.ok(text.includes('| Cache read | 960 | 95.0% |'))
  assert.ok(text.includes('| Cache write | 0 | 0.0% |'))
  assert.ok(text.includes('Average: 337 per conversation · 253 per turn · 168 per step'))
  assert.ok(text.includes('Conversations: 1,000'))
  assert.ok(text.includes('Subagents: 1 sessions · 10 · 1.0% of all usage'))

  assert.ok(text.includes('## Conversations (by Tokens)'))
  assert.ok(text.includes('| 1 | Big chat | 900 | 90.0% | 2 | 4 | 6 |'))
  assert.ok(text.includes('| 2 | Small \\| chat | 100 | 10.0% | 1 | 9 | 3 |'), 'pipes in titles are escaped')
  assert.ok(!text.includes('Untitled session'), 'inactive conversations stay out of the ranking')

  assert.ok(text.includes('## Subagents'))
  assert.ok(text.includes('| 1 | explorer | 10 | 100.0% | 1 | 1 | 2 | Big chat |'))

  assert.ok(text.includes('## Notes'))
  assert.ok(text.includes('- projection missing for session x'))
  assert.ok(text.endsWith('\n'))
})

test('the ranking follows the sort the dialog is showing', () => {
  const bySteps = buildSummary(report, t, { sort: 'steps' })
  assert.ok(bySteps.includes('## Conversations (by Steps)'))
  assert.ok(bySteps.includes('| 1 | Small \\| chat | 100 | 10.0% | 1 | 9 | 3 |'))
  assert.ok(bySteps.includes('| 2 | Big chat | 900 | 90.0% | 2 | 4 | 6 |'))

  const byCalls = buildSummary(report, t, { sort: 'calls' })
  assert.ok(byCalls.includes('## Conversations (by Calls)'))
  assert.ok(byCalls.includes('| 1 | Big chat | 900 | 90.0% | 2 | 4 | 6 |'))

  const unknown = buildSummary(report, t, { sort: 'bogus' })
  assert.ok(unknown.includes('## Conversations (by Tokens)'), 'an unknown sort falls back to tokens')
})

test('pending counts and archived scope are carried into the text', () => {
  const pending = {
    ...report,
    pending: true,
    includeArchived: true,
    total: { ...report.total, toolCalls: 11 },
    conversations: [
      report.conversations[0],
      { ...report.conversations[1], toolCalls: null },
    ],
  }
  const text = buildSummary(pending, t)
  assert.ok(text.includes('- Include archived'))
  assert.ok(text.includes('| Tool calls | 11+ |'))
  assert.ok(text.includes('| counting… |'))
  assert.ok(text.includes('## Notes'))
  assert.ok(text.includes('Tool-call counting is still running'))
})

test('an empty workspace still yields a complete document', () => {
  const empty = {
    workspace: { id: 'w', title: '', path: '' },
    generatedAt: 1,
    includeArchived: false,
    pending: false,
    main: { sessions: 0, turns: 0, steps: 0, toolCalls: 0, tokens: { totalTokens: 0 }, llmMs: 0, toolMs: 0, cacheHitRate: null },
    subagents: { sessions: 0, turns: 0, steps: 0, toolCalls: 0, tokens: { totalTokens: 0 }, llmMs: 0, toolMs: 0, cacheHitRate: null },
    total: { sessions: 0, turns: 0, steps: 0, toolCalls: 0, tokens: { totalTokens: 0 }, llmMs: 0, toolMs: 0, cacheHitRate: null },
    conversations: [],
    subagentConversations: [],
    warnings: [],
  }
  const text = buildSummary(empty, t)
  assert.ok(text.startsWith('# Workspace token usage\n'))
  assert.ok(text.includes('| Sessions | 0 |'))
  assert.ok(text.includes('**0** · Cache hit —'))
  assert.ok(text.includes('No conversation in this workspace has used tokens yet.'))
  assert.ok(text.includes('No subagent usage in this workspace.'))
  assert.ok(!text.includes('## Notes'))
})

test('the Chinese dictionary produces localised headings and columns', () => {
  const text = buildSummary(report, zh)
  assert.ok(text.startsWith('# 工作区 Token 统计 · ws\n'))
  assert.ok(text.includes('- 路径: `/tmp/ws`'))
  assert.ok(text.includes('- 数据截至 '))
  assert.ok(text.includes('## 概览'))
  assert.ok(text.includes('## 累计 Token'))
  assert.ok(text.includes('**1,010** · 缓存命中 96.0%'))
  assert.ok(text.includes('| 缓存读 | 960 | 95.0% |'))
  assert.ok(text.includes('平均: 每对话 337 · 每轮 253 · 每步 168'))
  assert.ok(text.includes('## 对话排行（按Token）'))
  assert.ok(text.includes('| 1 | Big chat | 900 | 90.0% | 2 | 4 | 6 |'))
  assert.ok(text.includes('## 子代理'))
  assert.ok(text.includes('## 说明'))
  assert.equal(NS, 'token-atlas')
})
