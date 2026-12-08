import { describe, expect, it } from 'vitest';
import type { ContentBlock } from '../core/types';
import {
  buildContentTimeline,
  buildPairedToolEntries,
  firstNonEmptyLine,
  summarizeToolArgs,
  toolIconName,
} from './toolTrace';

describe('toolTrace helpers', () => {
  it('maps native, builtin, and generic MCP tool names to semantic SVG icons', () => {
    expect(toolIconName('read')).toBe('fileText');
    expect(toolIconName('write')).toBe('edit');
    expect(toolIconName('edit')).toBe('edit');
    expect(toolIconName('ls')).toBe('folder');
    expect(toolIconName('find')).toBe('search');
    expect(toolIconName('grep')).toBe('search');
    expect(toolIconName('bash')).toBe('terminal');
    expect(toolIconName('skill')).toBe('plugin');
    expect(toolIconName('get_current_time')).toBe('clock');
    expect(toolIconName('schedule')).toBe('alarmClock');
    expect(toolIconName('mcp_custom_query')).toBe('wrench');
  });

  it('extracts compact single-line argument summaries across native, builtin, and MCP tools', () => {
    expect(summarizeToolArgs('read', { path: 'src/app.ts' })).toBe('src/app.ts');
    expect(summarizeToolArgs('read', { path: 'src/app.ts', offset: 42, limit: 100 })).toBe(
      'src/app.ts:L42',
    );
    expect(summarizeToolArgs('write', { path: 'docs/plan.md', content: 'hello' })).toBe(
      'docs/plan.md',
    );
    expect(summarizeToolArgs('edit', { path: 'main.go', oldText: 'a', newText: 'b' })).toBe(
      'main.go',
    );
    expect(summarizeToolArgs('ls', { path: 'backend/internal' })).toBe('backend/internal');
    expect(summarizeToolArgs('find', { pattern: '*.test.ts', path: 'frontend/src' })).toBe(
      '*.test.ts in frontend/src',
    );
    expect(summarizeToolArgs('grep', { pattern: 'TODO', path: '.' })).toBe('TODO');
    expect(summarizeToolArgs('bash', { command: '\n  go test -race ./...\n  echo done' })).toBe(
      'go test -race ./...',
    );
    expect(summarizeToolArgs('skill', { name: 'demo-skill' })).toBe('demo-skill');
    expect(summarizeToolArgs('get_current_time', { timezone: 'Asia/Shanghai' })).toBe(
      'Asia/Shanghai',
    );
    expect(summarizeToolArgs('schedule', { action: 'create', name: '晨报', hour: 8, minute: 30 })).toBe(
      'create · 晨报 08:30',
    );
    expect(summarizeToolArgs('schedule', { action: 'update', id: 'sched-1', name: '晚报' })).toBe(
      'update · 晚报',
    );
    expect(summarizeToolArgs('schedule', { action: 'list', current_topic_only: true })).toBe(
      'list · 当前话题',
    );
    expect(summarizeToolArgs('schedule', { action: 'delete', id: 'sched-1' })).toBe(
      'delete · sched-1',
    );
    expect(summarizeToolArgs('lookup', { q: 'alpha beta' })).toBe('alpha beta');
    expect(summarizeToolArgs('summarize', { depth: 2 })).toBe('2');
    expect(summarizeToolArgs('noop', {})).toBe('');
    expect(summarizeToolArgs('noop', null)).toBe('');

    const longCmd = `echo ${'x'.repeat(120)}`;
    const summarized = summarizeToolArgs('bash', { command: longCmd }, 40);
    expect(summarized.length).toBeLessThanOrEqual(40);
    expect(summarized.endsWith('…')).toBe(true);
  });

  it('extracts first non-empty line for interleaved thinking preview', () => {
    expect(firstNonEmptyLine('\n\n  First real line  \nSecond line')).toBe('First real line');
    expect(firstNonEmptyLine('   \n  ')).toBe('');
  });

  it('pairs parallel calls, repeated IDs, and orphan results without grouping into rounds', () => {
    const blocks: ContentBlock[] = [
      { type: 'toolCall', id: 'c1', name: 'read', arguments: { path: 'a.txt' } },
      { type: 'toolCall', id: 'c2', name: 'grep', arguments: { pattern: 'foo' } },
      { type: 'toolResult', toolCallId: 'c1', toolName: 'read', content: 'A' },
      { type: 'toolResult', toolCallId: 'c2', toolName: 'grep', content: 'B' },
      { type: 'toolCall', id: 'c1', name: 'edit', arguments: { path: 'a.txt' } },
      { type: 'toolResult', toolCallId: 'c1', toolName: 'edit', content: 'ok' },
      { type: 'toolResult', toolCallId: 'orphan', toolName: 'orphan', content: 'unmatched' },
    ];

    const paired = buildPairedToolEntries(blocks);
    expect(paired.entries.size).toBe(4);
    expect(paired.entries.get(0)?.resultIndex).toBe(2);
    expect(paired.entries.get(1)?.resultIndex).toBe(3);
    expect(paired.entries.get(4)?.resultIndex).toBe(5);
    expect(paired.entries.get(6)?.result?.content).toBe('unmatched');
    expect(Array.from(paired.pairedResultIndexes).sort((a, b) => a - b)).toEqual([2, 3, 5]);

    const timeline = buildContentTimeline(blocks, paired);
    expect(timeline).toEqual([
      {
        kind: 'process-group',
        startIndex: 0,
        endIndex: 6,
        stepIndexes: [0, 1, 4, 6],
        toolCount: 4,
        thinkingCount: 0,
        hasLaterSubstantiveBlock: false,
      },
    ]);
  });

  it('keeps single steps ungrouped while preserving whitespace-separated tools in one process group and splitting on substantive text', () => {
    const singleBlocks: ContentBlock[] = [
      { type: 'toolCall', id: 'c1', name: 'read', arguments: { path: 'a.txt' } },
      { type: 'toolResult', toolCallId: 'c1', toolName: 'read', content: 'A' },
      { type: 'text', text: 'Final answer' },
    ];
    expect(buildContentTimeline(singleBlocks, buildPairedToolEntries(singleBlocks))).toEqual([
      { kind: 'single-tool', blockIndex: 0, entryIndex: 0 },
      { kind: 'block', blockIndex: 2 },
    ]);

    // Text + HTML report followed by trailing tools keeps text top-level and trailing tools grouped.
    const reportThenTools: ContentBlock[] = [
      { type: 'text', text: '## 报告\n\n<div>card</div>' },
      { type: 'thinking', thinking: 'schedule cleanup' },
      { type: 'toolCall', id: 'w1', name: 'write', arguments: { path: 'out.md' } },
      { type: 'toolResult', toolCallId: 'w1', content: 'ok' },
    ];
    expect(buildContentTimeline(reportThenTools, buildPairedToolEntries(reportThenTools))).toEqual([
      { kind: 'block', blockIndex: 0 },
      {
        kind: 'process-group',
        startIndex: 1,
        endIndex: 2,
        stepIndexes: [1, 2],
        toolCount: 1,
        thinkingCount: 1,
        hasLaterSubstantiveBlock: false,
      },
    ]);

    // Group 1 (with whitespace-only text inside) -> Stage prose -> Group 2 -> Final report.
    const stagedBlocks: ContentBlock[] = [
      { type: 'thinking', thinking: 't1' },
      { type: 'toolCall', id: 's1', name: 'grep', arguments: { pattern: 'foo' } },
      { type: 'text', text: '  \n\t  ' },
      { type: 'toolResult', toolCallId: 's1', content: 'm1' },
      { type: 'toolCall', id: 's2', name: 'read', arguments: { path: 'foo.ts' } },
      { type: 'toolResult', toolCallId: 's2', content: 'm2' },
      { type: 'text', text: '阶段进展说明' },
      { type: 'toolCall', id: 's3', name: 'edit', arguments: { path: 'foo.ts' } },
      { type: 'toolResult', toolCallId: 's3', content: 'edited' },
      { type: 'toolCall', id: 's4', name: 'bash', arguments: { command: 'npm test' } },
      { type: 'toolResult', toolCallId: 's4', content: 'pass' },
      { type: 'text', text: '最终总结' },
    ];
    expect(buildContentTimeline(stagedBlocks, buildPairedToolEntries(stagedBlocks))).toEqual([
      {
        kind: 'process-group',
        startIndex: 0,
        endIndex: 4,
        stepIndexes: [0, 1, 4],
        toolCount: 2,
        thinkingCount: 1,
        hasLaterSubstantiveBlock: true,
      },
      { kind: 'block', blockIndex: 6 },
      {
        kind: 'process-group',
        startIndex: 7,
        endIndex: 9,
        stepIndexes: [7, 9],
        toolCount: 2,
        thinkingCount: 0,
        hasLaterSubstantiveBlock: true,
      },
      { kind: 'block', blockIndex: 11 },
    ]);
  });
});
