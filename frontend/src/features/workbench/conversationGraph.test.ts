import { describe, expect, it } from 'vitest';
import type { Conversation, Message } from '../../core/types';
import {
  collectSubtreeIds,
  computeAutoLayout,
  extractUserSummary,
  normalizeRect,
  rectIntersectsNode,
  resolveActiveBranchMessages,
  resolveActivePathSideRefs,
  resolveBranchSummaries,
  resolveSideRefBranchMessages,
  resolveSideRefMaterials,
  wouldCreateCycle,
  wouldCreateDependencyCycle,
  type GraphNode,
} from './conversationGraph';
import { computeSideRefTargetPorts, sidePort } from './conversationGraphGeometry';
import { activeChatMessages, chatReducer, initialChatState, streamingChatMessages } from '../chat/chatReducer';

function message(id: string, parentId = '', role = 'user'): Message {
  return { id, parentId, conversationId: 'topic', role, createdAt: '2026-11-23T01:00:00Z', blocks: [{ type: 'text', text: '  Context\n  ' + id }] };
}
const messages = [message('a'), message('b', 'a', 'assistant'), message('c', 'b'), message('d', 'a', 'assistant'), message('e')];
const conversation = { id: 'topic', activeLeafId: 'c', graphState: { enabled: true, branches: [
  { id: 'fork', label: '分支 4', parentMessageId: 'a', createdAt: '' }, { id: 'blank', label: '分支 5', createdAt: '' },
] } } as Conversation;
const ids = (items: Message[]) => items.map((item) => item.id);

describe('conversation graph', () => {
  it('projects the root-to-leaf path, anchored drafts, and an independent empty branch', () => {
    expect(resolveActiveBranchMessages(null, messages)).toBe(messages);
    expect(ids(resolveActiveBranchMessages(conversation, messages))).toEqual(['a', 'b', 'c']);
    const at = (activeBranchId: string) => ({ ...conversation, graphState: { ...conversation.graphState!, activeBranchId } });
    expect(ids(resolveActiveBranchMessages(at('fork'), messages))).toEqual(['a']);
    expect(resolveActiveBranchMessages(at('blank'), messages)).toEqual([]);
    expect(resolveBranchSummaries(conversation, messages).map((branch) => [branch.id, branch.messageIds])).toEqual([
      ['c', ['a', 'b', 'c']], ['d', ['a', 'd']], ['e', ['e']], ['fork', ['a']], ['blank', []],
    ]);
    const byId = new Map(messages.map((msg) => [msg.id, msg]));
    expect(wouldCreateCycle(byId, 'a', 'c')).toBe(true);
    expect(wouldCreateCycle(byId, 'a', 'a')).toBe(true);
    expect(wouldCreateCycle(byId, 'c', 'd')).toBe(false);
  });

  it('lays out the forest deterministically without overlaps and honors saved positions', () => {
    const rows = messages.map((msg) => msg.id === 'a' ? { ...msg, graphMeta: { collapsed: true, x: -300, y: 21 } } : msg);
    const layout = computeAutoLayout(conversation, rows, false);
    expect(layout).toEqual(computeAutoLayout(conversation, rows, false));
    expect(layout.find((node) => node.id === 'a')?.height).toBe(32);
    expect(extractUserSummary(rows[0])).toBe('Context a');
    for (const a of layout) for (const b of layout) {
      if (a === b) continue;
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    }
    expect(computeAutoLayout(conversation, rows)[0]).toMatchObject({ x: -300, y: 21 });
  });

  it('retries only the active successor and keeps alternate branches intact while streaming', () => {
    const state = { ...initialChatState, messages: [messages[0], messages[3], messages[1], messages[2]], conversation };
    const retry = chatReducer(state, { type: 'REGEN_PREPARE_START', targetMessageId: 'a', providerId: 'p', modelId: 'm', placeholderAssistantId: 'draft' });
    expect(ids(streamingChatMessages(retry, activeChatMessages(retry)))).toEqual(['a', 'draft', 'c']);
    const final = chatReducer(retry, { type: 'STREAM_EVENT', event: { type: 'message_end', message: message('b', 'a', 'assistant') }, fallbackProviderId: 'p', fallbackModelId: 'm' });
    expect(ids(activeChatMessages(final))).toEqual(['a', 'b', 'c']);
    expect(final.messages.find(({ id }) => id === 'd')).toEqual(messages[3]);
  });

  it('normalizes marquee rectangles, detects node intersections, collects subtrees safely, and respects sizeOverrides', () => {
    const rect = normalizeRect({ x: 180, y: 120 }, { x: 40, y: 20 });
    expect(rect).toEqual({ left: 40, top: 20, right: 180, bottom: 120 });
    expect(rectIntersectsNode(rect, { x: 60, y: 40, width: 80, height: 40 })).toBe(true);
    expect(rectIntersectsNode(rect, { x: 170, y: 110, width: 100, height: 60 })).toBe(true);
    expect(rectIntersectsNode(rect, { x: 181, y: 40, width: 80, height: 40 })).toBe(false);
    expect(rectIntersectsNode(rect, { x: 60, y: 121, width: 80, height: 40 })).toBe(false);

    const layout = computeAutoLayout(conversation, messages, false);
    expect(Array.from(collectSubtreeIds(layout, ['a'])).sort()).toEqual(['a', 'b', 'c', 'd', 'fork']);
    expect(Array.from(collectSubtreeIds(layout, ['b', 'e', 'missing'])).sort()).toEqual(['b', 'c', 'e']);

    const cyclic = [
      { id: 'x', parentId: 'y', x: 0, y: 0, width: 10, height: 10 },
      { id: 'y', parentId: 'x', x: 0, y: 0, width: 10, height: 10 },
    ];
    expect(Array.from(collectSubtreeIds(cyclic, ['x'])).sort()).toEqual(['x', 'y']);

    const overrides = new Map([
      ['b', { width: 420, height: 320 }],
      ['d', { width: 420, height: 320 }],
    ]);
    const expandedLayout = computeAutoLayout(conversation, messages, false, overrides);
    expect(expandedLayout.find((n) => n.id === 'b')).toMatchObject({ width: 420, height: 320 });
    for (const a of expandedLayout) for (const b of expandedLayout) {
      if (a === b) continue;
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    }
  });

  it('includes text notes in computeAutoLayout, preserves note positions during auto-layout, and isolates notes from branches/subtrees', () => {
    const withNotes = {
      ...conversation,
      graphState: {
        ...conversation.graphState!,
        notes: [
          { id: 'note-1', text: '架构备忘', x: 520, y: -80, createdAt: '2026-11-24T00:00:00Z' },
        ],
        noteEdges: [
          { id: 'edge-1', sourceId: 'note-1', sourcePort: 'left' as const, targetId: 'a', targetPort: 'right' as const },
        ],
      },
    } as Conversation;

    const auto = computeAutoLayout(withNotes, messages, false);
    const noteNode = auto.find((n) => n.id === 'note-1');
    expect(noteNode).toBeDefined();
    expect(noteNode?.note?.text).toBe('架构备忘');
    expect(noteNode).toMatchObject({ x: 520, y: -80 });
    expect(ids(resolveActiveBranchMessages(withNotes, messages))).toEqual(['a', 'b', 'c']);
    expect(resolveBranchSummaries(withNotes, messages).some((b) => b.id === 'note-1')).toBe(false);
    expect(collectSubtreeIds(auto, ['a']).has('note-1')).toBe(false);
  });

  it('enforces joint parent+sideRef DAG cycle checks and extracts deduplicated assistant-only side reference materials', () => {
    const u1 = message('u1', '', 'user');
    const a1 = message('a1', 'u1', 'assistant');
    const u2 = message('u2', 'a1', 'user');
    const a2 = message('a2', 'u2', 'assistant');
    const uSide = message('uSide', 'a1', 'user');
    const aSide = message('aSide', 'uSide', 'assistant');
    const uIndep = message('uIndep', '', 'user');
    const aIndep = message('aIndep', 'uIndep', 'assistant');
    const all = [u1, a1, u2, a2, uSide, aSide, uIndep, aIndep];

    // Self-loop and direct main ancestor rejected.
    expect(wouldCreateDependencyCycle(all, 'a2', 'a2')).toBe(true);
    expect(wouldCreateDependencyCycle(all, 'a2', 'a1')).toBe(true);
    expect(wouldCreateDependencyCycle(all, 'a2', 'u1')).toBe(true);
    // Forked and independent branches allowed.
    expect(wouldCreateDependencyCycle(all, 'a2', 'aSide')).toBe(false);
    expect(wouldCreateDependencyCycle(all, 'a2', 'aIndep')).toBe(false);

    // Transitive cycle across parent + sideRef rejected.
    const linked = all.map((m) =>
      m.id === 'a2' ? { ...m, graphMeta: { sideRefs: [{ sourceMessageId: 'aSide', side: 'right' as const }] } } : m,
    );
    expect(wouldCreateDependencyCycle(linked, 'aSide', 'a2')).toBe(true);
    expect(wouldCreateDependencyCycle(linked, 'uSide', 'a2')).toBe(true);

    // Extract forked branch: excludes shared ancestor a1 and user uSide, keeps only aSide.
    expect(ids(resolveSideRefBranchMessages(all, a2, 'aSide'))).toEqual(['aSide']);
    // Extract independent branch: keeps assistant aIndep, ignores uIndep.
    expect(ids(resolveSideRefBranchMessages(all, a2, 'aIndep'))).toEqual(['aIndep']);

    const targetWithMultiple: Message = {
      ...a2,
      graphMeta: {
        sideRefs: [
          { sourceMessageId: 'aSide', side: 'left' },
          { sourceMessageId: 'aIndep', side: 'right' },
        ],
      },
    };
    const materials = resolveSideRefMaterials(all, targetWithMultiple);
    expect(materials.branches).toHaveLength(2);
    expect(materials.text).toContain('<reference_materials>');
    expect(materials.text).toContain('Context\n  aSide');
    expect(materials.text).toContain('Context\n  aIndep');
    expect(materials.text).not.toContain('uSide');
    expect(materials.text).not.toContain('a1');
  });

  it('resolves node-scoped side references without walking ancestors', () => {
    const u1 = message('u1', '', 'user');
    const a1 = message('a1', 'u1', 'assistant');
    const u2 = message('u2', 'a1', 'user');
    const a2 = message('a2', 'u2', 'assistant');
    const uSide = message('uSide', 'a1', 'user');
    const aSide = message('aSide', 'uSide', 'assistant');
    const all = [u1, a1, u2, a2, uSide, aSide];
    const target: Message = {
      ...a2,
      graphMeta: {
        sideRefs: [
          { sourceMessageId: 'aSide', side: 'left', scope: 'node' },
          { sourceMessageId: 'uSide', side: 'right', scope: 'node' },
          { sourceMessageId: 'a1', side: 'left', scope: 'node' },
        ],
      },
    };
    const resolved = resolveSideRefMaterials(all, target);
    expect(resolved.branches.map((b) => [b.scope, ids(b.messages)])).toEqual([
      ['node', ['aSide']],
      ['node', ['uSide']],
      ['node', []],
    ]);
    expect(resolved.branches[1].sourceMessage?.id).toBe('uSide');
    expect(resolved.text).toContain('aSide');
    expect(resolved.text).toContain('uSide');
    expect(resolved.text).not.toContain('u1');
    expect(resolved.text).not.toContain('u2');
    expect(resolved.text).not.toContain('a2');
  });

  it('deduplicates shared branches across active path and isolates pre-compaction side refs', () => {
    const u0 = message('u0', '', 'user');
    const a0 = message('a0', 'u0', 'assistant');
    // Side branch B forked from u0, then extended by C.
    const uB = message('uB', 'u0', 'user');
    const aB = message('aB', 'uB', 'assistant');
    const uC = message('uC', 'aB', 'user');
    const aC = message('aC', 'uC', 'assistant');
    // Independent branch D attached before compaction, and re-attached after compaction.
    const uD = message('uD', '', 'user');
    const aD = message('aD', 'uD', 'assistant');

    const u0WithPreRef: Message = {
      ...u0,
      graphMeta: { sideRefs: [{ sourceMessageId: 'aD', side: 'left' }] },
    };
    const cmp: Message = {
      id: 'cmp1',
      conversationId: 'c1',
      parentId: 'a0',
      role: 'compaction',
      blocks: [{ type: 'compaction', text: 'compacted summary' }],
      createdAt: '2026-11-24T00:00:00Z',
    };
    const m1: Message = {
      ...message('m1', 'cmp1', 'user'),
      graphMeta: {
        sideRefs: [
          { sourceMessageId: 'aB', side: 'left' },
          { sourceMessageId: 'aD', side: 'right' },
        ],
      },
    };
    const m2: Message = {
      ...message('m2', 'm1', 'assistant'),
      graphMeta: { sideRefs: [{ sourceMessageId: 'aC', side: 'left' }] },
    };
    const m3Covered: Message = {
      ...message('m3', 'm2', 'user'),
      graphMeta: { sideRefs: [{ sourceMessageId: 'aB', side: 'left' }] },
    };

    const all = [u0WithPreRef, a0, uB, aB, uC, aC, uD, aD, cmp, m1, m2, m3Covered];
    const activePath = [u0WithPreRef, a0, cmp, m1, m2, m3Covered];
    const resolved = resolveActivePathSideRefs(all, activePath);

    // Pre-compaction side ref resolves cleanly without polluting active window seenIds.
    expect(resolved.get('u0')?.totalAdded).toBe(1);
    expect(resolved.get('m1')?.totalAdded).toBe(2);
    expect(resolved.get('m1')?.totalDeduped).toBe(0);
    expect(resolved.get('m1')?.text).toContain('Context\n  aB');
    expect(resolved.get('m1')?.text).toContain('Context\n  aD');
    expect(resolved.get('m1')?.text).toContain('\n\n---\n\n');

    // M2 extends B -> C: aB is deduped against M1, only aC is injected as delta, and pre-compaction a0 is excluded.
    const resM2 = resolved.get('m2')!;
    expect(resM2.totalAdded).toBe(1);
    expect(resM2.totalDeduped).toBe(1);
    expect(resM2.branches[0].addedMessages.map((m) => m.id)).toEqual(['aC']);
    expect(resM2.branches[0].dedupedMessages.map((m) => m.id)).toEqual(['aB']);
    expect(resM2.branches[0].addedText).toContain('aC');
    expect(resM2.branches[0].addedText).not.toContain('aB');
    expect(resM2.text).not.toContain('Context\n  a0');

    // Fully covered downstream anchor emits empty injection text.
    const resM3 = resolved.get('m3')!;
    expect(resM3.totalAdded).toBe(0);
    expect(resM3.totalDeduped).toBe(1);
    expect(resM3.branches[0].addedText).toBe('');
    expect(resM3.text).toBe('');
  });

  it('distributes multiple same-side side-ref target ports symmetrically without overlapping', () => {
    const targetNode: GraphNode = { id: 'm-target', parentId: '', x: 500, y: 200, width: 240, height: 100 };
    const srcTop: GraphNode = { id: 'src-top', parentId: '', x: 100, y: 40, width: 200, height: 80 };
    const srcMid: GraphNode = { id: 'src-mid', parentId: '', x: 100, y: 210, width: 200, height: 80 };
    const srcBot: GraphNode = { id: 'src-bot', parentId: '', x: 100, y: 380, width: 200, height: 80 };

    // Single edge still lands at exact vertical center.
    expect(sidePort(targetNode, 'left')).toEqual({ x: 500, y: 250 });

    const ports = computeSideRefTargetPorts([
      { key: 'm-target:src-bot', targetNode, sourceNode: srcBot, side: 'left' },
      { key: 'm-target:src-top', targetNode, sourceNode: srcTop, side: 'left' },
      { key: 'm-target:src-mid', targetNode, sourceNode: srcMid, side: 'left' },
    ]);
    const yTop = ports.get('m-target:src-top')!.y;
    const yMid = ports.get('m-target:src-mid')!.y;
    const yBot = ports.get('m-target:src-bot')!.y;
    expect(ports.get('m-target:src-top')!.x).toBe(500);
    expect(yTop).toBeLessThan(yMid);
    expect(yMid).toBeLessThan(yBot);
    expect(yMid).toBe(250);
    expect(yMid - yTop).toBe(18);
    expect(yBot - yMid).toBe(18);
    expect(yTop).toBeGreaterThanOrEqual(targetNode.y + 12);
    expect(yBot).toBeLessThanOrEqual(targetNode.y + targetNode.height - 12);
  });
});
