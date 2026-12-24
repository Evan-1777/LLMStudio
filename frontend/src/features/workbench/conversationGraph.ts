import type {
  Conversation,
  ConversationBranchSlot,
  ConversationGraphNote,
  Message,
  MessageSideRef,
  MessageSideRefScope,
} from '../../core/types';

export interface Point { x: number; y: number }
export interface Rect { left: number; top: number; right: number; bottom: number }
export interface GraphNode extends Point {
  id: string;
  parentId: string;
  width: number;
  height: number;
  message?: Message;
  branch?: ConversationBranchSlot;
  note?: ConversationGraphNote;
}

export function normalizeRect(a: Point, b: Point): Rect {
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    right: Math.max(a.x, b.x),
    bottom: Math.max(a.y, b.y),
  };
}

export function rectIntersectsNode(
  rect: Rect,
  node: Pick<GraphNode, 'x' | 'y' | 'width' | 'height'>,
): boolean {
  return (
    rect.left <= node.x + node.width &&
    rect.right >= node.x &&
    rect.top <= node.y + node.height &&
    rect.bottom >= node.y
  );
}

export function collectSubtreeIds(
  nodes: readonly GraphNode[],
  rootIds: Iterable<string>,
): Set<string> {
  const byId = new Set(nodes.map((node) => node.id));
  const children = new Map<string, string[]>();
  for (const node of nodes) {
    if (!node.parentId) continue;
    const list = children.get(node.parentId);
    if (list) list.push(node.id);
    else children.set(node.parentId, [node.id]);
  }
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const id of rootIds) {
    if (byId.has(id) && !visited.has(id)) {
      visited.add(id);
      queue.push(id);
    }
  }
  for (let i = 0; i < queue.length; i++) {
    for (const childId of children.get(queue[i]) ?? []) {
      if (!visited.has(childId)) {
        visited.add(childId);
        queue.push(childId);
      }
    }
  }
  return visited;
}

function *ancestors<T extends { parentId?: string }>(byId: ReadonlyMap<string, T>, leaf: string) {
  const seen = new Set<string>();
  for (let id = leaf; id && !seen.has(id); ) {
    const node = byId.get(id);
    if (!node) return;
    seen.add(id);
    yield { id, node };
    id = node.parentId ?? '';
  }
}

export const indexMessages = (messages: readonly Message[]) => new Map(messages.map((message) => [message.id, message]));
export const pathTo = (byId: ReadonlyMap<string, Message>, leaf: string) => Array.from(ancestors(byId, leaf), ({ node }) => node).reverse();

export function resolveActiveBranchMessages(conversation: Conversation | null, messages: Message[]): Message[] {
  const graph = conversation?.graphState;
  if (!graph?.enabled) return messages;
  const slot = graph.branches?.find((branch) => branch.id === graph.activeBranchId);
  return pathTo(indexMessages(messages), (slot ? slot.parentMessageId : conversation?.activeLeafId) ?? '');
}

export function resolveBranchSummaries(conversation: Conversation, messages: Message[]) {
  if (!conversation.graphState?.enabled) return [];
  const slots = conversation.graphState.branches ?? [];
  const byId = indexMessages(messages);
  const parents = new Set(messages.map((m) => m.parentId).concat(slots.map((s) => s.parentMessageId)));
  return [
    ...messages.filter((m) => !parents.has(m.id)).map((m, index) => ({
      id: m.id, label: '分支 ' + (index + 1), leafMessageId: m.id,
      messageIds: pathTo(byId, m.id).map((entry) => entry.id),
    })),
    ...slots.map((s) => ({
      id: s.id, label: s.label, branchId: s.id,
      messageIds: pathTo(byId, s.parentMessageId ?? '').map((entry) => entry.id),
    })),
  ];
}

export function wouldCreateCycle(byId: ReadonlyMap<string, { parentId?: string }>, childId: string, newParentId: string): boolean {
  for (const { id } of ancestors(byId, newParentId)) if (id === childId) return true;
  return childId === newParentId;
}

export function wouldCreateDependencyCycle(
  messages: readonly Message[],
  targetId: string,
  sourceId: string,
): boolean {
  if (!targetId || !sourceId || targetId === sourceId) return true;
  const byId = indexMessages(messages);
  const target = byId.get(targetId);
  const source = byId.get(sourceId);
  if (!target || !source) return true;
  if (target.role !== 'user' && target.role !== 'assistant') return true;
  if (source.role !== 'user' && source.role !== 'assistant') return true;
  // Reject if source is already on target's direct parent chain.
  for (const { id } of ancestors(byId, targetId)) {
    if (id === sourceId) return true;
  }
  // Joint DAG cycle check across parentId + sideRefs: adding targetId -> sourceId
  // forms a cycle iff targetId is reachable from sourceId.
  const visited = new Set<string>([sourceId]);
  const queue: string[] = [sourceId];
  for (let i = 0; i < queue.length; i++) {
    const cur = byId.get(queue[i]);
    if (!cur) continue;
    const nextIds: string[] = [];
    if (cur.parentId) nextIds.push(cur.parentId);
    for (const ref of cur.graphMeta?.sideRefs ?? []) {
      if (ref.sourceMessageId) nextIds.push(ref.sourceMessageId);
    }
    for (const nextId of nextIds) {
      if (nextId === targetId) return true;
      if (!visited.has(nextId)) {
        visited.add(nextId);
        queue.push(nextId);
      }
    }
  }
  return false;
}

export function extractSideRefMessageText(message: Message): string {
  const parts: string[] = [];
  for (const block of message.blocks) {
    if ((block.type === 'text' || block.type === 'compaction') && typeof block.text === 'string') {
      const trimmed = block.text.trim();
      if (trimmed) parts.push(trimmed);
    }
  }
  return parts.join('\n\n');
}

const SIDE_REF_SEPARATOR = '\n\n---\n\n';

function markMessageAncestors(
  byId: ReadonlyMap<string, Message>,
  mainAncestors: Set<string>,
  message: Message,
): void {
  let curId = message.id || message.parentId || '';
  let first = true;
  while (curId && !mainAncestors.has(curId)) {
    mainAncestors.add(curId);
    const cur = byId.get(curId);
    if (cur) {
      curId = cur.parentId ?? '';
    } else if (first && curId === message.id) {
      curId = message.parentId ?? '';
    } else {
      break;
    }
    first = false;
  }
}

export function resolveSideRefBranchMessages(
  allMessages: readonly Message[],
  targetMessage: Message,
  sourceMessageId: string,
  mainAncestorsOverride?: ReadonlySet<string>,
): Message[] {
  const byId = indexMessages(allMessages);
  let mainAncestors = mainAncestorsOverride;
  if (!mainAncestors) {
    const built = new Set<string>();
    markMessageAncestors(byId, built, targetMessage);
    mainAncestors = built;
  }
  const chain: Message[] = [];
  const walked = new Set<string>();
  for (let id = sourceMessageId; id && !walked.has(id); ) {
    if (mainAncestors.has(id)) break;
    const node = byId.get(id);
    if (!node) break;
    walked.add(id);
    chain.push(node);
    id = node.parentId ?? '';
  }
  chain.reverse();
  return chain.filter((msg) => msg.role === 'assistant');
}

export interface ResolvedSideRefBranch {
  ref: MessageSideRef;
  scope: MessageSideRefScope;
  sourceMessage?: Message;
  messages: Message[];
  addedMessages: Message[];
  dedupedMessages: Message[];
  addedCount: number;
  dedupedCount: number;
  addedText: string;
  preview: string;
}

export interface ResolvedMessageSideRefs {
  text: string;
  branches: ResolvedSideRefBranch[];
  totalAdded: number;
  totalDeduped: number;
}

function resolveSideRefsForMessage(
  allMessages: readonly Message[],
  byId: ReadonlyMap<string, Message>,
  mainAncestors: ReadonlySet<string>,
  seenMsg: Set<string>,
  targetMessage: Message,
): ResolvedMessageSideRefs {
  const refs = targetMessage.graphMeta?.sideRefs ?? [];
  if (!refs.length) {
    return { text: '', branches: [], totalAdded: 0, totalDeduped: 0 };
  }
  const mergedParts: string[] = [];
  const branches: ResolvedSideRefBranch[] = [];
  let totalAdded = 0;
  let totalDeduped = 0;
  for (const ref of refs) {
    const scope: MessageSideRefScope = ref.scope === 'node' ? 'node' : 'branch';
    let messages: Message[];
    if (scope === 'node') {
      const src = byId.get(ref.sourceMessageId);
      messages =
        src && !mainAncestors.has(src.id) && (src.role === 'user' || src.role === 'assistant')
          ? [src]
          : [];
    } else {
      messages = resolveSideRefBranchMessages(allMessages, targetMessage, ref.sourceMessageId, mainAncestors);
    }
    const branchParts: string[] = [];
    const addedParts: string[] = [];
    const addedMessages: Message[] = [];
    const dedupedMessages: Message[] = [];
    for (const msg of messages) {
      const content = extractSideRefMessageText(msg);
      if (content) branchParts.push(content);
      if (seenMsg.has(msg.id)) {
        dedupedMessages.push(msg);
      } else {
        seenMsg.add(msg.id);
        addedMessages.push(msg);
        if (content) {
          addedParts.push(content);
          mergedParts.push(content);
        }
      }
    }
    const addedCount = addedMessages.length;
    const dedupedCount = dedupedMessages.length;
    totalAdded += addedCount;
    totalDeduped += dedupedCount;
    branches.push({
      ref,
      scope,
      sourceMessage: scope === 'node' ? messages[0] : undefined,
      messages,
      addedMessages,
      dedupedMessages,
      addedCount,
      dedupedCount,
      addedText: addedCount > 0 ? addedParts.join(SIDE_REF_SEPARATOR) : '',
      preview: branchParts.join(SIDE_REF_SEPARATOR),
    });
  }
  const text = mergedParts.length
    ? `<reference_materials>\n${mergedParts.join(SIDE_REF_SEPARATOR)}\n</reference_materials>`
    : '';
  return { text, branches, totalAdded, totalDeduped };
}

export function resolveSideRefMaterials(
  allMessages: readonly Message[],
  targetMessage: Message,
): ResolvedMessageSideRefs {
  const refs = targetMessage.graphMeta?.sideRefs ?? [];
  if (!refs.length) return { text: '', branches: [], totalAdded: 0, totalDeduped: 0 };
  const byId = indexMessages(allMessages);
  const mainAncestors = new Set<string>();
  markMessageAncestors(byId, mainAncestors, targetMessage);
  return resolveSideRefsForMessage(allMessages, byId, mainAncestors, new Set<string>(), targetMessage);
}

/**
 * Resolves side references along an active chronological path in backend-isomorphic order.
 * Splits at the latest compaction checkpoint so pre-compaction messages do not pollute
 * the active prompt window deduplication set while main ancestors still bridge across compaction.
 */
export function resolveActivePathSideRefs(
  allMessages: readonly Message[],
  activePathMessages: readonly Message[],
): Map<string, ResolvedMessageSideRefs> {
  const result = new Map<string, ResolvedMessageSideRefs>();
  if (!activePathMessages.length) return result;
  const byId = indexMessages(allMessages);

  const resolveSlice = (slice: readonly Message[]) => {
    if (!slice.length) return;
    let compactIdx = -1;
    for (let i = slice.length - 1; i >= 0; i--) {
      if (slice[i].role === 'compaction') {
        compactIdx = i;
        break;
      }
    }
    if (compactIdx > 0) {
      resolveSlice(slice.slice(0, compactIdx));
    }
    const windowSlice = compactIdx >= 0 ? slice.slice(compactIdx) : slice;
    const mainAncestors = new Set<string>();
    const seenMsg = new Set<string>();
    for (const msg of windowSlice) {
      markMessageAncestors(byId, mainAncestors, msg);
      if (msg.graphMeta?.sideRefs?.length) {
        result.set(msg.id, resolveSideRefsForMessage(allMessages, byId, mainAncestors, seenMsg, msg));
      }
    }
  };

  resolveSlice(activePathMessages);
  return result;
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' [代码] ')
    .replace(/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*$/gm, ' ')
    .replace(/^\s*\||\s*$/gm, '')
    .replace(/\s*\|\s*/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/(^|\s)#{1,6}\s+/g, '$1')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\*\*|__/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractNodePreview(message: Message): string {
  const joined = message.blocks
    .flatMap((block) =>
      (block.type === 'text' || block.type === 'compaction') && typeof block.text === 'string'
        ? [block.text]
        : [],
    )
    .join(' ');
  return stripInlineMarkdown(joined).slice(0, 260);
}

export function extractUserSummary(message: Message): string {
  return message.graphMeta?.summary?.trim() || Array.from(extractNodePreview(message)).slice(0, 40).join('') || '用户消息';
}

export function computeAutoLayout(
  conversation: Conversation,
  messages: Message[],
  useSavedPositions = true,
  sizeOverrides?: ReadonlyMap<string, { width: number; height: number }>,
): GraphNode[] {
  const graph = conversation.graphState;
  const nodes: GraphNode[] = messages.map((message, index) => {
    const summary = message.role === 'user' && message.graphMeta?.collapsed;
    const compact = message.role === 'compaction';
    const override = sizeOverrides?.get(message.id);
    return {
      message, id: message.id, parentId: graph?.enabled ? message.parentId ?? '' : messages[index - 1]?.id ?? '',
      x: 0, y: 0,
      width: override?.width ?? (summary ? 196 : compact ? 208 : 248),
      height: override?.height ?? (summary ? 32 : compact ? 40 : message.role === 'user' ? 92 : 104),
    };
  });
  for (const branch of graph?.branches ?? []) {
    const override = sizeOverrides?.get(branch.id);
    nodes.push({
      branch, id: branch.id, parentId: branch.parentMessageId ?? '',
      x: 0, y: 0, width: override?.width ?? 212, height: override?.height ?? 68,
    });
  }
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const children = new Map<string, GraphNode[]>();
  const roots: GraphNode[] = [];
  for (const node of nodes) {
    if (!byId.has(node.parentId)) roots.push(node);
    else {
      const row = children.get(node.parentId) ?? [];
      row.push(node);
      children.set(node.parentId, row);
    }
  }
  // Measure the forest bottom-up, then allocate each subtree a disjoint lane.
  const queue = roots.map((node) => ({ node, depth: 0 }));
  const rowHeights: number[] = [];
  for (let i = 0; i < queue.length; i++) {
    const { node, depth } = queue[i];
    rowHeights[depth] = Math.max(rowHeights[depth] ?? 0, node.height);
    for (const child of children.get(node.id) ?? []) queue.push({ node: child, depth: depth + 1 });
  }
  const gap = 36;
  const rowY = [0];
  for (const height of rowHeights) rowY.push(rowY[rowY.length - 1] + height + 52);
  const spans = new Map<string, number>();
  const childSpan = (row: GraphNode[]) => row.reduce((sum, child) => sum + spans.get(child.id)! + gap, -gap);
  for (let i = queue.length - 1; i >= 0; i--) {
    const { node } = queue[i];
    spans.set(node.id, Math.max(node.width, childSpan(children.get(node.id) ?? [])));
  }
  const lanes = new Map<string, number>();
  const assign = (row: GraphNode[], x: number) => {
    for (const child of row) {
      lanes.set(child.id, x);
      x += spans.get(child.id)! + gap;
    }
  };
  assign(roots, 0);
  for (const { node, depth } of queue) {
    const center = lanes.get(node.id)! + spans.get(node.id)! / 2;
    node.x = center - node.width / 2;
    node.y = rowY[depth] + (rowHeights[depth] - node.height) / 2;
    const row = children.get(node.id) ?? [];
    assign(row, center - childSpan(row) / 2);
  }
  if (useSavedPositions) {
    for (const node of nodes) {
      const saved = node.branch ?? node.message?.graphMeta;
      node.x = saved?.x ?? node.x;
      node.y = saved?.y ?? node.y;
    }
  }
  for (const note of graph?.notes ?? []) {
    const override = sizeOverrides?.get(note.id);
    nodes.push({
      note,
      id: note.id,
      parentId: '',
      x: note.x ?? 0,
      y: note.y ?? 0,
      width: override?.width ?? 148,
      height: override?.height ?? 44,
    });
  }
  return nodes;
}
