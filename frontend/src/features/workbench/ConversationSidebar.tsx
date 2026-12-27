import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../app/AppProvider';
import {
  Button,
  Dropdown,
  DropdownItem,
  EmptyState,
  ErrorBanner,
  SkeletonList,
  Icon,
  IconButton,
  SegmentedControl,
} from '../../components/ui';
import { useRowDrag } from '../../components/ui/useRowDrag';
import { GatewayError } from '../../core/gateway';
import type {
  CloudConnectionState,
  Conversation,
  ConversationGroup,
  ConversationSearchHit,
  TopicScope,
  WorkspaceEntry,
} from '../../core/types';
import {
  WorkspaceFileTree,
  type WorkspaceCreateTrigger,
  type WorkspaceDirsRefreshTrigger,
} from '../agent/WorkspaceFileTree';
import { parentDirOf } from '../agent/WorkspaceDialogs';
import { WorkspaceFileViewer } from '../agent/WorkspaceFileViewer';
import {
  SessionInspector,
  type DraftSessionParams,
} from './SessionInspector';
import { SchedulePanel } from '../schedule/SchedulePanel';
import {
  ConversationSidebarDialogs,
  type SidebarGroupModalMode,
  type SidebarMoveTarget,
} from './ConversationSidebarDialogs';

function formatShortTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const now = new Date();
  return dt.toDateString() === now.toDateString()
    ? dt.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : dt.toLocaleDateString('zh-CN', {
        year: dt.getFullYear() === now.getFullYear() ? undefined : 'numeric',
        month: 'numeric', day: 'numeric',
      });
}

function renderHighlightedSnippet(snippet: string, needle: string) {
  if (!needle) return snippet;
  const lower = snippet.toLowerCase();
  const parts: Array<string | { key: number; text: string }> = [];
  let cursor = 0;
  let key = 0;
  while (cursor < snippet.length) {
    const idx = lower.indexOf(needle, cursor);
    if (idx < 0) {
      parts.push(snippet.slice(cursor));
      break;
    }
    if (idx > cursor) {
      parts.push(snippet.slice(cursor, idx));
    }
    parts.push({ key: key++, text: snippet.slice(idx, idx + needle.length) });
    cursor = idx + needle.length;
  }
  return parts.map((part) =>
    typeof part === 'string' ? (
      part
    ) : (
      <mark key={part.key} className="wb-search-mark">
        {part.text}
      </mark>
    ),
  );
}

function cloudIconClass(state: CloudConnectionState): string {
  switch (state) {
    case 'auth-required':
      return 'wb-foot-status__icon--warn';
    case 'error':
      return 'wb-foot-status__icon--error';
    case 'connected':
    case 'checking':
    case 'disconnected':
      return '';
  }
}

function cloudStatusLabel(state: CloudConnectionState): string {
  switch (state) {
    case 'connected':
      return '云端在线';
    case 'checking':
      return '连接中';
    case 'auth-required':
      return '云端需令牌';
    case 'error':
      return '云端异常';
    case 'disconnected':
      return '云端离线';
  }
}

function isConflictError(err: unknown): boolean {
  return (
    err instanceof GatewayError &&
    (err.statusCode === 409 || err.code === 'CONFLICT')
  );
}

interface DropTarget {
  bucketKey: string;
  pinned: boolean;
  groupId: string | null;
  beforeId: string | null;
}

type GroupDrop = { groupId: string; beforeId: string | null; edge: 'before' | 'after' };
type OrganizationDrop = { kind: 'topic'; target: DropTarget } | { kind: 'group'; target: GroupDrop };

interface BucketSection {
  key: string;
  label: string;
  pinned: boolean;
  group: ConversationGroup | null;
  items: Conversation[];
}

function bucketKeyForTarget(pinned: boolean, groupId: string | null): string {
  if (pinned) return 'pinned';
  return groupId ? `group:${groupId}` : 'ungrouped';
}

export function ConversationSidebar({
  assistantId,
  conversations,
  groups,
  activeConversationId,
  activeConversation,
  draftSessionParams,
  inspectorOpen,
  drawerOpen,
  manageMode,
  isBusy,
  scope = 'cloud',
  onScopeChange,
  onManageModeChange,
  onSelectConversation,
  onNewConversation,
  onCloseInspector,
  onCloseDrawer,
  onConversationPatched,
  onConversationsDeleted,
  onSaveDraftSessionParams,
  lastSyncedAt = null,
  syncingServer = false,
  onSyncServer,
  defaultProviderId,
  defaultModelId,
  scheduleRefreshTrigger = 0,
  onReloadActiveConversation,
  onOpenConversationSchedule,
  onSchedulesChanged,
}: {
  assistantId: string;
  conversations: Conversation[];
  groups: ConversationGroup[];
  activeConversationId: string | null;
  activeConversation: Conversation | null;
  draftSessionParams: DraftSessionParams;
  inspectorOpen: boolean;
  drawerOpen: boolean;
  manageMode: boolean;
  isBusy: boolean;
  scope?: TopicScope;
  onScopeChange?: (next: TopicScope) => void;
  onManageModeChange: (next: boolean) => void;
  onSelectConversation: (id: string, targetMessageId?: string) => void;
  onNewConversation: () => void;
  onCloseInspector: () => void;
  onCloseDrawer: () => void;
  onConversationPatched: (updated: Conversation) => void;
  onConversationsDeleted: (
    deletedIds: string[],
    remaining: Conversation[],
  ) => void;
  onSaveDraftSessionParams: (next: DraftSessionParams) => void;
  lastSyncedAt?: string | null;
  syncingServer?: boolean;
  onSyncServer?: () => void;
  defaultProviderId?: string;
  defaultModelId?: string;
  scheduleRefreshTrigger?: number;
  onReloadActiveConversation?: () => Promise<void>;
  onOpenConversationSchedule?: (conversation: Conversation) => void;
  onSchedulesChanged?: () => void;
}) {
  const navigate = useNavigate();
  const {
    gateway,
    isDesktop,
    cloudConnectionState,
    resources,
    connectionEpoch,
    upsertLocalConversation,
    applyConversationOrganizationSnapshot,
    uploadConversations,
    pullConversations,
    runningConversationIds,
    toast,
  } = useApp();

  const reqScope: TopicScope | undefined = isDesktop ? scope : undefined;
  const cloudOffline = isDesktop && scope === 'cloud' && cloudConnectionState !== 'connected';
  const canBrowseWorkspace = !isDesktop || scope === 'cloud';

  const [rightPanelTab, setRightPanelTab] = useState<'topics' | 'files' | 'schedules'>('topics');
  const [scheduleCreateTrigger, setScheduleCreateTrigger] = useState(0);
  const [scheduleReloadTrigger, setScheduleReloadTrigger] = useState(0);
  const [fileManageMode, setFileManageMode] = useState(false);
  const [workspaceAvailable, setWorkspaceAvailable] = useState(false);
  const [fileCreateTrigger, setFileCreateTrigger] = useState<WorkspaceCreateTrigger | null>(null);
  const clearFileCreateTrigger = useCallback(() => setFileCreateTrigger(null), []);
  const [fileDirsRefreshTrigger, setFileDirsRefreshTrigger] = useState<WorkspaceDirsRefreshTrigger | null>(null);
  const [viewingEntry, setViewingEntry] = useState<WorkspaceEntry | null>(null);
  const [viewingInitialMode, setViewingInitialMode] = useState<'preview' | 'edit' | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState('');
  const [remoteSearchHits, setRemoteSearchHits] = useState<
    ReadonlyMap<string, ConversationSearchHit>
  >(() => new Map());
  const [searchFailed, setSearchFailed] = useState(false);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [remoteSearching, setRemoteSearching] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [mutating, setMutating] = useState(false);
  const [transferringIds, setTransferringIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [batchTransferring, setBatchTransferring] = useState(false);
  const [conflictPrompt, setConflictPrompt] = useState<{
    direction: 'upload' | 'pull';
    ids: string[];
  } | null>(null);
  const [forcingConflict, setForcingConflict] = useState(false);

  // Dialog target states (internal form & submit logic live in ConversationSidebarDialogs)
  const [renamingConv, setRenamingConv] = useState<Conversation | null>(null);
  const [groupModalMode, setGroupModalMode] = useState<SidebarGroupModalMode>(null);
  const [deletingConvs, setDeletingConvs] = useState<Conversation[] | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<ConversationGroup | null>(null);
  const [moveTarget, setMoveTarget] = useState<SidebarMoveTarget | null>(null);

  const listContainerRef = useRef<HTMLDivElement>(null);
  const currentEpoch = useRef(connectionEpoch);
  currentEpoch.current = connectionEpoch;

  // Clear local selection & search on assistant, scope, or gateway switch.
  useEffect(() => {
    setSelectedIds(new Set());
    setSearchQuery('');
    onManageModeChange(false);
  }, [assistantId, connectionEpoch, onManageModeChange, scope]);

  useEffect(() => {
    setExpandedGroupIds(new Set());
  }, [connectionEpoch]);

  useEffect(() => {
    if (!canBrowseWorkspace) {
      setRightPanelTab('topics');
      setFileCreateTrigger(null);
      setFileManageMode(false);
      setViewingEntry(null);
      setViewingInitialMode(undefined);
    }
  }, [canBrowseWorkspace]);

  useEffect(() => {
    setFileManageMode(false);
    setViewingEntry(null);
    setViewingInitialMode(undefined);
  }, [connectionEpoch]);

  useEffect(() => {
    if (cloudOffline) {
      setFileManageMode(false);
      setViewingEntry(null);
      setViewingInitialMode(undefined);
    }
  }, [cloudOffline]);

  useEffect(() => {
    if (!manageMode) {
      setSelectedIds(new Set());
    }
  }, [manageMode]);

  const sortedGroups = useMemo(
    () =>
      [...groups].sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        const createdCmp = a.createdAt.localeCompare(b.createdAt);
        if (createdCmp !== 0) return createdCmp;
        return a.id.localeCompare(b.id);
      }),
    [groups],
  );

  const groupById = useMemo(() => {
    const map = new Map<string, ConversationGroup>();
    for (const g of sortedGroups) {
      map.set(g.id, g);
    }
    return map;
  }, [sortedGroups]);

  const trimmedSearch = searchQuery.trim().toLowerCase();
  const isSearching = trimmedSearch.length > 0;

  useEffect(() => {
    const rawQuery = searchQuery.trim();
    setSearchFailed(false);
    setRemoteSearchHits(new Map());
    if (!rawQuery || cloudOffline) {
      setRemoteSearching(false);
      return;
    }
    const controller = new AbortController();
    setRemoteSearching(true);
    const timer = window.setTimeout(() => {
      gateway
        .searchConversations(
          { assistantId, q: rawQuery },
          controller.signal,
          reqScope,
        )
        .then((hits) => {
          if (controller.signal.aborted) return;
          const next = new Map<string, ConversationSearchHit>();
          for (const hit of hits) {
            next.set(hit.conversationId, hit);
          }
          setRemoteSearchHits(next);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setSearchFailed(true);
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setRemoteSearching(false);
          }
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      setRemoteSearching(false);
    };
  }, [assistantId, cloudOffline, connectionEpoch, gateway, reqScope, searchQuery, searchAttempt]);

  const filtered = useMemo(() => {
    if (!trimmedSearch) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(trimmedSearch) ||
        remoteSearchHits.has(c.id),
    );
  }, [conversations, remoteSearchHits, trimmedSearch]);

  const bucketItemsMap = useMemo(() => {
    const map = new Map<string, Conversation[]>();
    for (const c of conversations) {
      const key = bucketKeyForTarget(
        Boolean(c.pinned),
        c.groupId && groupById.has(c.groupId) ? c.groupId : null,
      );
      const list = map.get(key);
      if (list) list.push(c);
      else map.set(key, [c]);
    }
    return map;
  }, [conversations, groupById]);

  const visibleFilteredIds = useMemo(
    () => filtered.map((c) => c.id),
    [filtered],
  );
  const selectedVisibleCount = useMemo(
    () => visibleFilteredIds.filter((id) => selectedIds.has(id)).length,
    [selectedIds, visibleFilteredIds],
  );
  const allFilteredSelected =
    visibleFilteredIds.length > 0 &&
    selectedVisibleCount === visibleFilteredIds.length;

  const selectedConvs = useMemo(
    () => conversations.filter((c) => selectedIds.has(c.id)),
    [conversations, selectedIds],
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelection = (ids: readonly string[], allSelected: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAllFiltered = () => toggleSelection(visibleFilteredIds, allFilteredSelected);

  const toggleGroupCollapse = (groupId: string) => {
    setExpandedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const handleBatchPin = async (ids: string[], pinned: boolean) => {
    if (ids.length === 0 || mutating) return;
    setMutating(true);
    try {
      const snap = await gateway.batchConversations(
        {
          assistantId,
          ids,
          operation: 'pin',
          pinned,
        },
        undefined,
        reqScope,
      );
      applyConversationOrganizationSnapshot(
        assistantId,
        { conversations: snap.conversations, groups: snap.groups },
        undefined,
        reqScope,
      );
    } catch (err) {
      toast(err instanceof GatewayError ? err.message : '置顶操作失败', 'error');
    } finally {
      setMutating(false);
    }
  };

  const canReorder = !isSearching && !manageMode && !mutating && !inspectorOpen &&
    !renamingConv && !groupModalMode && !moveTarget && !deletingConvs && !deletingGroup;

  const runReorder = async (request: () => Promise<{ conversations: Conversation[]; groups: ConversationGroup[] }>) => {
    if (!canReorder) return;
    setMutating(true);
    try {
      const snap = await request();
      applyConversationOrganizationSnapshot(assistantId, snap, connectionEpoch, reqScope);
    } catch (err) {
      if (connectionEpoch === currentEpoch.current) {
        toast(err instanceof GatewayError ? err.message : '排序保存失败', 'error');
      }
    } finally {
      setMutating(false);
    }
  };

  const executeReorder = (conv: Conversation, target: DropTarget) => {
    const sourceBucket = bucketKeyForTarget(
      Boolean(conv.pinned),
      conv.groupId && groupById.has(conv.groupId) ? conv.groupId : null,
    );
    if (sourceBucket === target.bucketKey) {
      const items = bucketItemsMap.get(sourceBucket) ?? [];
      const i = items.findIndex((c) => c.id === conv.id);
      if (i < 0 || (items[i + 1]?.id ?? null) === target.beforeId) return;
    }
    return runReorder(() =>
      gateway.reorderConversations(
        {
          assistantId,
          ids: [conv.id],
          ...(target.pinned ? { pinned: true } : { pinned: false, groupId: target.groupId }),
          beforeId: target.beforeId,
        },
        undefined,
        reqScope,
      ),
    );
  };

  const moveGroup = (id: string, beforeId: string | null) => {
    const i = sortedGroups.findIndex((g) => g.id === id);
    if (i < 0 || (sortedGroups[i + 1]?.id ?? null) === beforeId) return;
    return runReorder(() =>
      gateway.reorderConversationGroup({ assistantId, id, beforeId }, undefined, reqScope),
    );
  };

  const handleSingleTransfer = async (
    direction: 'upload' | 'pull',
    conv: Conversation,
  ) => {
    if (transferringIds.has(conv.id) || batchTransferring) return;
    setTransferringIds((prev) => new Set(prev).add(conv.id));
    try {
      if (direction === 'upload') {
        await uploadConversations([conv.id], false);
        toast('已上传至云端');
      } else {
        await pullConversations([conv.id], false);
        toast('已拉取至本地');
      }
    } catch (err) {
      if (isConflictError(err)) {
        setConflictPrompt({ direction, ids: [conv.id] });
      } else {
        toast(err instanceof GatewayError ? err.message : '传输失败', 'error');
      }
    } finally {
      setTransferringIds((prev) => {
        const next = new Set(prev);
        next.delete(conv.id);
        return next;
      });
    }
  };

  const handleBatchTransfer = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || batchTransferring) return;
    const direction: 'upload' | 'pull' = scope === 'local' ? 'upload' : 'pull';
    setBatchTransferring(true);
    try {
      const result =
        direction === 'upload'
          ? await uploadConversations(ids, false)
          : await pullConversations(ids, false);
      if ('succeeded' in result) {
        const conflicts = result.failed.filter(
          (item) => item.conflict || item.code === 'CONFLICT',
        );
        const nonConflicts = result.failed.filter(
          (item) => !(item.conflict || item.code === 'CONFLICT'),
        );
        if (result.succeeded.length > 0 && conflicts.length === 0 && nonConflicts.length === 0) {
          toast(
            direction === 'upload'
              ? `已上传 ${result.succeeded.length} 个话题`
              : `已拉取 ${result.succeeded.length} 个话题`,
          );
          onManageModeChange(false);
        } else if (nonConflicts.length > 0) {
          toast(nonConflicts[0].message || '部分话题传输失败', 'error');
        }
        if (conflicts.length > 0) {
          setConflictPrompt({ direction, ids: conflicts.map((c) => c.id) });
        }
      } else {
        toast(direction === 'upload' ? '已上传至云端' : '已拉取至本地');
        onManageModeChange(false);
      }
    } catch (err) {
      if (isConflictError(err)) {
        setConflictPrompt({ direction, ids });
      } else {
        toast(err instanceof GatewayError ? err.message : '批量传输失败', 'error');
      }
    } finally {
      setBatchTransferring(false);
    }
  };

  const handleConfirmConflictForce = async () => {
    if (!conflictPrompt || forcingConflict) return;
    const { direction, ids } = conflictPrompt;
    setForcingConflict(true);
    try {
      const result =
        direction === 'upload'
          ? await uploadConversations(ids, true)
          : await pullConversations(ids, true);
      if ('succeeded' in result) {
        if (result.failed.length > 0) {
          toast(result.failed[0].message || '覆盖失败', 'error');
        } else {
          toast(
            direction === 'upload'
              ? `已覆盖云端 ${result.succeeded.length} 个话题`
              : `已覆盖本地 ${result.succeeded.length} 个话题`,
          );
        }
      } else {
        toast(direction === 'upload' ? '已覆盖云端话题' : '已覆盖本地话题');
      }
      setConflictPrompt(null);
      if (manageMode) onManageModeChange(false);
    } catch (err) {
      toast(err instanceof GatewayError ? err.message : '覆盖失败', 'error');
    } finally {
      setForcingConflict(false);
    }
  };

  const handleStepMove = (conv: Conversation, direction: 'up' | 'down') => {
    const isPinned = Boolean(conv.pinned);
    const validGroupId =
      conv.groupId && groupById.has(conv.groupId) ? conv.groupId : null;
    const key = bucketKeyForTarget(isPinned, validGroupId);
    const items = bucketItemsMap.get(key) ?? [];
    const idx = items.findIndex((c) => c.id === conv.id);
    if (idx < 0) return;

    let beforeId: string | null = null;
    if (direction === 'up') {
      if (idx === 0) return;
      beforeId = items[idx - 1].id;
    } else {
      if (idx >= items.length - 1) return;
      beforeId = items[idx + 2]?.id ?? null;
    }

    void executeReorder(conv, {
      bucketKey: key,
      pinned: isPinned,
      groupId: isPinned ? null : validGroupId,
      beforeId,
    });
  };

  const computeDropTarget = (container: HTMLElement, clientY: number, draggingConvId: string): DropTarget | null => {

    const sectionEls = Array.from(
      container.querySelectorAll<HTMLElement>('[data-drop-bucket]'),
    );
    if (sectionEls.length === 0) return null;

    let chosenSection = sectionEls[sectionEls.length - 1];
    let bestDist = Infinity;
    for (const sec of sectionEls) {
      const r = sec.getBoundingClientRect();
      if (clientY >= r.top && clientY <= r.bottom) {
        chosenSection = sec;
        break;
      }
      const dist =
        clientY < r.top ? r.top - clientY : clientY - r.bottom;
      if (dist < bestDist) {
        bestDist = dist;
        chosenSection = sec;
      }
    }

    const bucketKey = chosenSection.dataset.dropBucket || 'ungrouped';
    const pinned = chosenSection.dataset.dropPinned === 'true';
    const rawGroup = chosenSection.dataset.dropGroupId ?? '';
    const groupId = pinned ? null : rawGroup || null;

    const rowEls = Array.from(
      chosenSection.querySelectorAll<HTMLElement>('[data-topic-id]'),
    ).filter((el) => el.dataset.topicId !== draggingConvId);

    let beforeId: string | null = null;
    if (!pinned && groupId !== null && rowEls.length === 0) {
      beforeId = bucketItemsMap.get(bucketKey)?.find((c) => c.id !== draggingConvId)?.id ?? null;
    } else {
      for (const rowEl of rowEls) {
        const r = rowEl.getBoundingClientRect();
        const midY = r.top + r.height / 2;
        if (clientY < midY) {
          beforeId = rowEl.dataset.topicId ?? null;
          break;
        }
      }
    }
    return { bucketKey, pinned, groupId, beforeId };
  };

  const { drag, bind } = useRowDrag<OrganizationDrop>(canReorder, (source, { clientX, clientY }) => {
    const container = listContainerRef.current;
    if (!container) return null;
    const bounds = container.getBoundingClientRect();
    if (clientX < bounds.left || clientX >= bounds.right || clientY < bounds.top || clientY >= bounds.bottom) return null;
    if (source.startsWith('topic:')) {
      const target = computeDropTarget(container, clientY, source.slice(6));
      return target ? { kind: 'topic', target } : null;
    }

    const id = source.slice(6);
    const head = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-group-head]');
    const groupId = head?.dataset.groupHead;
    if (!head || !groupId || id === groupId || !container.contains(head)) return null;
    const rect = head.getBoundingClientRect();
    const edge = clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    const candidates = sortedGroups.filter((g) => g.id !== id);
    const i = candidates.findIndex((g) => g.id === groupId);
    if (i < 0) return null;
    const beforeId = candidates[i + (edge === 'after' ? 1 : 0)]?.id ?? null;
    if ((sortedGroups[sortedGroups.findIndex((g) => g.id === id) + 1]?.id ?? null) === beforeId) return null;
    return { kind: 'group', target: { groupId, beforeId, edge } };
  }, (source, drop) => {
    const id = source.slice(6);
    if (drop.kind === 'group') {
      void moveGroup(id, drop.target.beforeId);
    } else {
      const conv = conversations.find((c) => c.id === id);
      if (conv) void executeReorder(conv, drop.target);
    }
  }, `${connectionEpoch}:${assistantId}`);

  const draggingId = drag?.id.startsWith('topic:') ? drag.id.slice(6) : null;
  const dropTarget = drag?.target?.kind === 'topic' ? drag.target.target : null;
  const groupDrop = drag?.target?.kind === 'group' ? drag.target.target : null;

  const sections = useMemo<BucketSection[]>(() => {
    const pinnedItems: Conversation[] = [];
    const byGroup = new Map<string, Conversation[]>();
    for (const g of sortedGroups) {
      byGroup.set(g.id, []);
    }
    const ungroupedItems: Conversation[] = [];

    for (const conv of filtered) {
      if (conv.pinned) {
        pinnedItems.push(conv);
      } else if (conv.groupId && byGroup.has(conv.groupId)) {
        byGroup.get(conv.groupId)!.push(conv);
      } else {
        ungroupedItems.push(conv);
      }
    }

    const out: BucketSection[] = [];
    if (pinnedItems.length > 0 || draggingId !== null) {
      out.push({
        key: 'pinned',
        label: '置顶',
        pinned: true,
        group: null,
        items: pinnedItems,
      });
    }
    for (const g of sortedGroups) {
      const items = byGroup.get(g.id) ?? [];
      if (isSearching && items.length === 0) continue;
      out.push({
        key: `group:${g.id}`,
        label: g.name,
        pinned: false,
        group: g,
        items,
      });
    }
    if (
      ungroupedItems.length > 0 ||
      draggingId !== null ||
      (!isSearching && sortedGroups.length > 0)
    ) {
      out.push({
        key: 'ungrouped',
        label: sortedGroups.length > 0 || pinnedItems.length > 0 ? '未分组' : '全部话题',
        pinned: false,
        group: null,
        items: ungroupedItems,
      });
    }
    return out;
  }, [draggingId, filtered, isSearching, sortedGroups]);

  return (
    <>
      <aside
        className={`wb-history ${drawerOpen ? 'wb-history--drawer-open' : ''}`.trim()}
        aria-label={
          inspectorOpen
            ? '话题参数'
            : rightPanelTab === 'files' && canBrowseWorkspace
              ? '工作区文件'
              : rightPanelTab === 'schedules' && canBrowseWorkspace
                ? '定时任务'
                : '话题'
        }
      >
        {inspectorOpen ? (
          <SessionInspector
            conversation={activeConversation}
            draftParams={draftSessionParams}
            isBusy={isBusy}
            scope={reqScope}
            onClose={onCloseInspector}
            onSaved={(updated) => {
              upsertLocalConversation(updated, reqScope);
              onConversationPatched(updated);
            }}
            onSaveDraft={onSaveDraftSessionParams}
          />
        ) : (
          <>
            <div className={`wb-history__head${rightPanelTab === 'files' && canBrowseWorkspace ? ' ws-history-head' : ''}`}>
              {canBrowseWorkspace ? (
                <SegmentedControl<'topics' | 'files' | 'schedules'>
                  ariaLabel="右侧面板"
                  value={rightPanelTab}
                  onChange={(next) => {
                    setRightPanelTab(next);
                    if (next !== 'topics' && manageMode) {
                      onManageModeChange(false);
                    }
                    if (next !== 'files') {
                      setFileCreateTrigger(null);
                      setFileManageMode(false);
                    }
                  }}
                  options={[
                    {
                      value: 'topics',
                      ariaLabel: '话题',
                      title: '话题',
                      label: <Icon name="history" size={14} />,
                    },
                    {
                      value: 'files',
                      ariaLabel: '工作区文件',
                      title: '工作区文件',
                      label: <Icon name="folder" size={14} />,
                    },
                    {
                      value: 'schedules',
                      ariaLabel: '定时任务',
                      title: '定时任务',
                      label: <Icon name="alarmClock" size={14} />,
                    },
                  ]}
                />
              ) : (
                <span>话题</span>
              )}
              <div className="wb-history__actions">
                {rightPanelTab === 'files' && canBrowseWorkspace ? (
                  <>
                    <IconButton
                      size="sm"
                      icon="filePlus"
                      label="新建文件"
                      disabled={!workspaceAvailable || cloudOffline}
                      onClick={() => setFileCreateTrigger('file')}
                    />
                    <IconButton
                      size="sm"
                      icon="folderPlus"
                      label="新建文件夹"
                      disabled={!workspaceAvailable || cloudOffline}
                      onClick={() => setFileCreateTrigger('dir')}
                    />
                    <IconButton
                      size="sm"
                      icon="checkSquare"
                      label={fileManageMode ? '退出管理' : '管理文件'}
                      active={fileManageMode}
                      disabled={!workspaceAvailable || cloudOffline}
                      onClick={() => setFileManageMode((v) => !v)}
                    />
                  </>
                ) : rightPanelTab === 'schedules' && canBrowseWorkspace ? (
                  <>
                    <IconButton
                      size="sm"
                      icon="refresh"
                      label="刷新定时任务"
                      disabled={cloudOffline}
                      onClick={() => setScheduleReloadTrigger((n) => n + 1)}
                    />
                    <IconButton
                      size="sm"
                      icon="plus"
                      label="新建定时任务"
                      disabled={cloudOffline}
                      onClick={() => setScheduleCreateTrigger((n) => n + 1)}
                    />
                  </>
                ) : (
                  <>
                    <IconButton
                      size="sm"
                      icon="folderPlus"
                      label="新建分组"
                      disabled={mutating || cloudOffline}
                      onClick={() => setGroupModalMode({ kind: 'create' })}
                    />
                    <IconButton
                      size="sm"
                      icon="checkSquare"
                      label={manageMode ? '退出管理' : '管理话题'}
                      active={manageMode}
                      disabled={cloudOffline}
                      onClick={() => onManageModeChange(!manageMode)}
                    />
                    <IconButton
                      size="sm"
                      icon="plus"
                      label="新建话题"
                      disabled={cloudOffline}
                      onClick={onNewConversation}
                    />
                  </>
                )}
                {drawerOpen ? (
                  <IconButton
                    size="sm"
                    icon="close"
                    label={
                      rightPanelTab === 'files' && canBrowseWorkspace
                        ? '关闭工作区栏'
                        : rightPanelTab === 'schedules' && canBrowseWorkspace
                          ? '关闭定时任务栏'
                          : '关闭话题栏'
                    }
                    className="wb-mobile-only"
                    onClick={onCloseDrawer}
                  />
                ) : null}
              </div>
            </div>

            <div className="wb-history__body">
              {isDesktop ? (
                <div className="wb-scope-switch">
                  <SegmentedControl<TopicScope>
                    ariaLabel="话题存储域"
                    value={scope}
                    onChange={(next) => onScopeChange?.(next)}
                    options={[
                      {
                        value: 'local',
                        ariaLabel: '本地话题',
                        title: '本地话题',
                        count: resources.localConversations.length,
                        label: <Icon name="hardDrive" size={16} />,
                      },
                      {
                        value: 'cloud',
                        ariaLabel: '云端话题',
                        title: '云端话题',
                        count:
                          cloudConnectionState === 'connected'
                            ? resources.cloudConversations.length
                            : undefined,
                        label: <Icon name="cloud" size={16} />,
                      },
                    ]}
                  />
                </div>
              ) : null}

              {rightPanelTab === 'schedules' && canBrowseWorkspace ? (
                <SchedulePanel
                  scope={reqScope}
                  cloudOffline={cloudOffline}
                  activeConversationId={activeConversationId}
                  defaultAssistantId={assistantId}
                  defaultProviderId={defaultProviderId}
                  defaultModelId={defaultModelId}
                  refreshTrigger={scheduleRefreshTrigger + scheduleReloadTrigger}
                  createTrigger={scheduleCreateTrigger}
                  onOpenConversation={(convId) => onSelectConversation(convId)}
                  onReloadActiveConversation={
                    onReloadActiveConversation ?? (() => Promise.resolve())
                  }
                  onSchedulesChanged={() => onSchedulesChanged?.()}
                />
              ) : rightPanelTab === 'files' && canBrowseWorkspace ? (
                <div className="ws-tree-wrap">
                  <WorkspaceFileTree
                    gateway={gateway}
                    scope={reqScope}
                    isDesktop={isDesktop}
                    cloudConnectionState={cloudConnectionState}
                    connectionEpoch={connectionEpoch}
                    selectedPath={viewingEntry?.path ?? null}
                    manageMode={fileManageMode}
                    createTrigger={fileCreateTrigger}
                    onCreateTriggerConsumed={clearFileCreateTrigger}
                    dirsRefreshTrigger={fileDirsRefreshTrigger}
                    onManageModeChange={setFileManageMode}
                    onAvailabilityChange={setWorkspaceAvailable}
                    onSelectEntry={(entry, initialMode) => {
                      setViewingInitialMode(initialMode);
                      setViewingEntry(entry);
                    }}
                    onEntryMoved={(oldPath, nextEntry) => {
                      setViewingEntry((prev) => {
                        if (!prev) return null;
                        if (prev.path === oldPath) {
                          return nextEntry;
                        }
                        if (prev.path.startsWith(`${oldPath}/`)) {
                          const suffix = prev.path.slice(oldPath.length);
                          return { ...prev, path: `${nextEntry.path}${suffix}` };
                        }
                        return prev;
                      });
                    }}
                    onEntriesDeleted={(deletedPaths) => {
                      setViewingEntry((prev) => {
                        if (!prev) return null;
                        const affected = deletedPaths.some(
                          (d) => prev.path === d || prev.path.startsWith(`${d}/`),
                        );
                        return affected ? null : prev;
                      });
                    }}
                  />
                </div>
              ) : (
                <>
                  {!cloudOffline ? (
                    <div className="wb-search-wrap">
                      <Icon name="search" size={14} className="wb-search-icon" />
                      <input
                        type="search"
                        className={`wb-search-input ${remoteSearching ? 'wb-search-input--searching' : ''}`.trim()}
                        aria-label="搜索话题"
                        placeholder="搜索话题"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                      {remoteSearching ? (
                        <span
                          className="wb-search-spinner"
                          role="status"
                          aria-label="正在搜索"
                        >
                          <span className="ui-spinner ui-spinner--sm" aria-hidden="true" />
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {searchFailed && isSearching && (
                    <ErrorBanner message="正文搜索失败" onRetry={() => setSearchAttempt(n => n + 1)} />
                  )}
                  {manageMode && !cloudOffline ? (
              <div className="wb-manage-bar" role="region" aria-label="批量管理">
                <span className="wb-manage-bar__count">
                  <span aria-hidden="true">{selectedIds.size}</span>
                  <span className="sr-only">已选 {selectedIds.size} 项</span>
                </span>
                <div className="wb-manage-bar__actions">
                  <IconButton
                    size="sm"
                    icon="checkSquare"
                    active={allFilteredSelected}
                    label={allFilteredSelected ? '取消全选' : '全选'}
                    disabled={visibleFilteredIds.length === 0 || mutating}
                    onClick={toggleSelectAllFiltered}
                  />
                  {isDesktop ? (
                    <IconButton
                      size="sm"
                      icon={scope === 'local' ? 'cloudUpload' : 'cloudDownload'}
                      label={scope === 'local' ? '批量上传至云端' : '批量拉取至本地'}
                      loading={batchTransferring}
                      disabled={
                        selectedIds.size === 0 ||
                        mutating ||
                        cloudConnectionState !== 'connected'
                      }
                      onClick={() => void handleBatchTransfer()}
                    />
                  ) : null}
                  <IconButton
                    size="sm"
                    icon="folder"
                    label="移至分组"
                    disabled={selectedIds.size === 0 || mutating}
                    onClick={() =>
                      setMoveTarget({
                        ids: Array.from(selectedIds),
                        initialGroupId: selectedConvs[0]?.groupId ?? null,
                      })
                    }
                  />
                  <IconButton
                    size="sm"
                    icon={
                      selectedConvs.length > 0 &&
                      selectedConvs.every((c) => Boolean(c.pinned))
                        ? 'pinOff'
                        : 'pin'
                    }
                    label={
                      selectedConvs.length > 0 &&
                      selectedConvs.every((c) => Boolean(c.pinned))
                        ? '取消置顶'
                        : '置顶'
                    }
                    disabled={selectedIds.size === 0 || mutating}
                    onClick={() => {
                      const allPinned =
                        selectedConvs.length > 0 &&
                        selectedConvs.every((c) => Boolean(c.pinned));
                      void handleBatchPin(Array.from(selectedIds), !allPinned);
                    }}
                  />
                  <button
                    type="button"
                    className="ui-icon-btn ui-icon-btn--sm ui-icon-btn--danger wb-manage-bar__delete"
                    aria-label={`删除 (${selectedIds.size})`}
                    title={`删除 (${selectedIds.size})`}
                    disabled={selectedIds.size === 0 || mutating}
                    onClick={() => setDeletingConvs(selectedConvs)}
                  >
                    <Icon name="trash" size={14} />
                    <span className="wb-badge-count" aria-hidden="true">
                      {selectedIds.size}
                    </span>
                  </button>
                  <IconButton
                    size="sm"
                    icon="close"
                    label="完成"
                    onClick={() => onManageModeChange(false)}
                  />
                </div>
              </div>
            ) : null}

            <div className="wb-topic-groups" ref={listContainerRef}>
              {cloudOffline ? (
                <div className="wb-scope-empty">
                  <EmptyState
                    icon="cloud"
                    title="未连接云端"
                    action={
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => navigate('/settings/connection')}
                      >
                        连接云端
                      </Button>
                    }
                  />
                </div>
              ) : conversations.length === 0 && sortedGroups.length === 0 ? (
                <div className="wb-topic-empty">暂无话题</div>
              ) : isSearching && filtered.length === 0 ? (
                remoteSearching ? (
                  <SkeletonList rows={3} rowHeight={56} label="搜索话题中" />
                ) : !searchFailed && (
                  <div className="wb-topic-empty" role="status">无匹配话题</div>
                )
              ) : (
                sections.map((section) => {
                  const group = section.group;
                  const sectionSelectedCount = manageMode
                    ? section.items.filter(({ id }) => selectedIds.has(id)).length
                    : 0;
                  const sectionChecked = section.items.length > 0 && sectionSelectedCount === section.items.length;
                  const groupIndex = group ? sortedGroups.findIndex((g) => g.id === group.id) : -1;
                  const isCollapsed =
                    section.group !== null &&
                    !isSearching &&
                    !expandedGroupIds.has(section.group.id);
                  const isBucketDropTarget =
                    draggingId !== null &&
                    dropTarget?.bucketKey === section.key;
                  const isTailDropTarget =
                    isBucketDropTarget && dropTarget?.beforeId === null;

                  return (
                    <section
                      key={section.key}
                      className={`wb-topic-section ${
                        isBucketDropTarget ? 'wb-topic-section--drop' : ''
                      }`.trim()}
                      data-drop-bucket={section.key}
                      data-drop-pinned={section.pinned ? 'true' : 'false'}
                      data-drop-group-id={section.group?.id ?? ''}
                    >
                      <div
                        className="wb-topic-section__head"
                        data-group-head={group?.id}
                        data-group-drop={groupDrop && groupDrop.groupId === group?.id ? groupDrop.edge : undefined}
                      >
                        {manageMode ? (
                          <label className="wb-topic-check wb-topic-check--section">
                            <input
                              type="checkbox"
                              aria-label={`选择分区 ${section.label}${isSearching ? '的搜索结果' : ''}`}
                              checked={sectionChecked}
                              disabled={section.items.length === 0 || mutating}
                              ref={(input) => {
                                if (input) input.indeterminate = sectionSelectedCount > 0 && !sectionChecked;
                              }}
                              onChange={() => toggleSelection(section.items.map(({ id }) => id), sectionChecked)}
                            />
                          </label>
                        ) : null}
                        {section.group ? (
                          <button
                            {...bind(`group:${section.group.id}`)}
                            type="button"
                            draggable={false}
                            className="wb-topic-group__toggle"
                            aria-expanded={!isCollapsed}
                            onClick={() =>
                              toggleGroupCollapse(section.group!.id)
                            }
                          >
                            <Icon
                              name={isCollapsed ? 'chevronRight' : 'chevronDown'}
                              size={12}
                            />
                            <span className="wb-topic-group__name">
                              {section.label}
                            </span>
                            <span className="wb-topic-group__count">
                              {section.items.length}
                            </span>
                          </button>
                        ) : (
                          <span className="wb-topic-group__label">
                            {section.label}
                          </span>
                        )}

                        {section.group ? (
                          <Dropdown
                            align="end"
                            trigger={
                              <IconButton
                                size="sm"
                                icon="ellipsis"
                                label={`分组操作 ${section.group.name}`}
                                disabled={mutating}
                              />
                            }
                          >
                            {canReorder && sortedGroups.length > 1 ? (
                              <>
                                <DropdownItem disabled={groupIndex === 0} onSelect={() => void moveGroup(group!.id, sortedGroups[groupIndex - 1]?.id ?? null)}>
                                  <Icon name="arrowUp" size={14} /><span>上移</span>
                                </DropdownItem>
                                <DropdownItem disabled={groupIndex === sortedGroups.length - 1} onSelect={() => void moveGroup(group!.id, sortedGroups[groupIndex + 2]?.id ?? null)}>
                                  <Icon name="arrowDown" size={14} /><span>下移</span>
                                </DropdownItem>
                              </>
                            ) : null}
                            <DropdownItem
                              onSelect={() =>
                                setGroupModalMode({
                                  kind: 'rename',
                                  group: section.group!,
                                })
                              }
                            >
                              <Icon name="edit" size={14} />
                              <span>重命名分组</span>
                            </DropdownItem>
                            <DropdownItem
                              onSelect={() => setDeletingGroup(section.group!)}
                            >
                              <Icon name="trash" size={14} />
                              <span>删除分组</span>
                            </DropdownItem>
                          </Dropdown>
                        ) : null}
                      </div>

                      {!isCollapsed ? (
                        section.items.length === 0 ? (
                          group || draggingId !== null ? (
                            <div
                              className={`wb-topic-section__empty ${
                                isTailDropTarget ? 'wb-topic-row--drop-tail' : ''
                              }`.trim()}
                            >
                              {group ? '空分组' : null}
                            </div>
                          ) : null
                        ) : (
                          <div
                            className={
                              isTailDropTarget ? 'wb-topic-list--drop-tail' : ''
                            }
                          >
                            {section.items.map((conv) => {
                              const active = conv.id === activeConversationId;
                              const selected = selectedIds.has(conv.id);
                              const bucketKey = bucketKeyForTarget(
                                Boolean(conv.pinned),
                                conv.groupId && groupById.has(conv.groupId)
                                  ? conv.groupId
                                  : null,
                              );
                              const fullBucket =
                                bucketItemsMap.get(bucketKey) ?? [];
                              const posInBucket = fullBucket.findIndex(
                                (c) => c.id === conv.id,
                              );
                              const canMoveUp = !isSearching && posInBucket > 0;
                              const canMoveDown =
                                !isSearching &&
                                posInBucket >= 0 &&
                                posInBucket < fullBucket.length - 1;
                              const pinnedGroupName =
                                conv.pinned && conv.groupId
                                  ? groupById.get(conv.groupId)?.name
                                  : undefined;
                              const isDropBefore =
                                draggingId !== null &&
                                dropTarget?.bucketKey === section.key &&
                                dropTarget?.beforeId === conv.id;
                              const searchHit = isSearching
                                ? remoteSearchHits.get(conv.id)
                                : undefined;

                              return (
                                <div
                                  key={conv.id}
                                  data-topic-id={conv.id}
                                  className={[
                                    'wb-topic-row',
                                    active ? 'wb-topic-row--active' : '',
                                    selected ? 'wb-topic-row--selected' : '',
                                    draggingId === conv.id
                                      ? 'wb-topic-row--dragging'
                                      : '',
                                    isDropBefore
                                      ? 'wb-topic-row--drop-before'
                                      : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' ')}
                                >
                                  {manageMode ? (
                                    <label
                                      className="wb-topic-check"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <input
                                        type="checkbox"
                                        aria-label={`选择 ${conv.title}`}
                                        checked={selected}
                                        onChange={() => toggleSelect(conv.id)}
                                      />
                                    </label>
                                  ) : null}

                                  <button
                                    {...bind(`topic:${conv.id}`)}
                                    type="button"
                                    draggable={false}
                                    className="wb-topic-row__btn"
                                    title={conv.title}
                                    aria-current={
                                      !manageMode && active ? 'true' : undefined
                                    }
                                    onClick={() => {
                                      if (manageMode) {
                                        toggleSelect(conv.id);
                                      } else {
                                        onSelectConversation(
                                          conv.id,
                                          searchHit?.messageId,
                                        );
                                      }
                                    }}
                                  >
                                    <span className="wb-topic-row__title">
                                      {conv.title}
                                    </span>
                                    {searchHit?.snippet ? (
                                      <span
                                        className="wb-topic-row__snippet"
                                        title={searchHit.snippet}
                                      >
                                        {renderHighlightedSnippet(
                                          searchHit.snippet,
                                          trimmedSearch,
                                        )}
                                      </span>
                                    ) : null}
                                    <span className="wb-topic-row__sub">
                                      {conv.mode === 'agent' && <span className="wb-topic-agent" title="Agent"><Icon name="terminal" size={13} /><span className="sr-only">Agent</span></span>}
                                      {runningConversationIds.has(conv.id) ? (
                                        <span
                                          className="wb-topic-running"
                                          role="status"
                                          aria-label="运行中"
                                          title="后台运行中"
                                        >
                                          <span
                                            className="ui-spinner ui-spinner--sm wb-topic-running__spinner"
                                            aria-hidden="true"
                                          />
                                          <span
                                            className="wb-topic-running__dot"
                                            aria-hidden="true"
                                          />
                                        </span>
                                      ) : null}
                                      <span className="wb-topic-row__time">
                                        {formatShortTime(
                                          conv.updatedAt || conv.createdAt,
                                        )}
                                      </span>
                                      {isDesktop && conv.syncState === 'synced' ? (
                                        <span
                                          className="wb-topic-sync-dot"
                                          aria-label="已同步"
                                          title="已同步"
                                        />
                                      ) : null}
                                      {pinnedGroupName ? (
                                        <span className="wb-topic-row__group-tag">
                                          {pinnedGroupName}
                                        </span>
                                      ) : null}
                                    </span>
                                  </button>

                                  {!manageMode ? (
                                    <div
                                      className="wb-topic-row__actions"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {isDesktop && !conv.ephemeral ? (
                                        <IconButton
                                          size="sm"
                                          icon={
                                            scope === 'local'
                                              ? 'cloudUpload'
                                              : 'cloudDownload'
                                          }
                                          label={
                                            scope === 'local'
                                              ? '上传至云端'
                                              : '拉取至本地'
                                          }
                                          loading={transferringIds.has(conv.id)}
                                          disabled={
                                            mutating ||
                                            batchTransferring ||
                                            cloudConnectionState !== 'connected'
                                          }
                                          onClick={() =>
                                            void handleSingleTransfer(
                                              scope === 'local' ? 'upload' : 'pull',
                                              conv,
                                            )
                                          }
                                        />
                                      ) : null}
                                      <Dropdown
                                        align="end"
                                        trigger={
                                          <IconButton
                                            size="sm"
                                            icon="ellipsis"
                                            label={`更多操作 ${conv.title}`}
                                            disabled={mutating}
                                          />
                                        }
                                      >
                                        {isDesktop && !conv.ephemeral ? (
                                          <DropdownItem
                                            disabled={
                                              cloudConnectionState !== 'connected' ||
                                              transferringIds.has(conv.id) ||
                                              batchTransferring
                                            }
                                            onSelect={() =>
                                              void handleSingleTransfer(
                                                scope === 'local' ? 'upload' : 'pull',
                                                conv,
                                              )
                                            }
                                          >
                                            <Icon
                                              name={
                                                scope === 'local'
                                                  ? 'cloudUpload'
                                                  : 'cloudDownload'
                                              }
                                              size={14}
                                            />
                                            <span>
                                              {scope === 'local'
                                                ? '上传至云端'
                                                : '拉取至本地'}
                                            </span>
                                          </DropdownItem>
                                        ) : null}
                                        {canBrowseWorkspace &&
                                        !conv.ephemeral &&
                                        conv.mode === 'agent' &&
                                        !cloudOffline &&
                                        onOpenConversationSchedule ? (
                                          <DropdownItem
                                            onSelect={() =>
                                              onOpenConversationSchedule(conv)
                                            }
                                          >
                                            <Icon name="alarmClock" size={14} />
                                            <span>定时任务</span>
                                          </DropdownItem>
                                        ) : null}
                                        <DropdownItem
                                          onSelect={() => setRenamingConv(conv)}
                                        >
                                          <Icon name="edit" size={14} />
                                          <span>重命名</span>
                                        </DropdownItem>
                                        <DropdownItem
                                          onSelect={() =>
                                            void handleBatchPin(
                                              [conv.id],
                                              !conv.pinned,
                                            )
                                          }
                                        >
                                          <Icon name="pin" size={14} />
                                          <span>
                                            {conv.pinned ? '取消置顶' : '置顶'}
                                          </span>
                                        </DropdownItem>
                                        <DropdownItem
                                          onSelect={() =>
                                            setMoveTarget({
                                              ids: [conv.id],
                                              initialGroupId: conv.groupId ?? null,
                                            })
                                          }
                                        >
                                          <Icon name="folder" size={14} />
                                          <span>移至分组</span>
                                        </DropdownItem>
                                        {canMoveUp ? (
                                          <DropdownItem
                                            onSelect={() =>
                                              handleStepMove(conv, 'up')
                                            }
                                          >
                                            <Icon name="arrowUp" size={14} />
                                            <span>上移</span>
                                          </DropdownItem>
                                        ) : null}
                                        {canMoveDown ? (
                                          <DropdownItem
                                            onSelect={() =>
                                              handleStepMove(conv, 'down')
                                            }
                                          >
                                            <Icon name="arrowDown" size={14} />
                                            <span>下移</span>
                                          </DropdownItem>
                                        ) : null}
                                        <DropdownItem
                                          onSelect={() =>
                                            setDeletingConvs([conv])
                                          }
                                        >
                                          <Icon name="trash" size={14} />
                                          <span>删除</span>
                                        </DropdownItem>
                                      </Dropdown>
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        )
                      ) : null}
                    </section>
                  );
                })
              )}
              </div>
                </>
              )}
            </div>
            <div className="wb-history__foot">
              {isDesktop ? (
                <div className="wb-foot-status">
                  <button
                    type="button"
                    className="wb-foot-status__cloud"
                    onClick={() => navigate('/settings/connection')}
                    title={
                      cloudConnectionState === 'connected'
                        ? '云端连接设置'
                        : '前往连接云端'
                    }
                  >
                    <Icon
                      name="cloud"
                      size={15}
                      className={`wb-foot-status__icon ${cloudIconClass(cloudConnectionState)}`.trim()}
                    />
                    <span className="wb-foot-status__label">
                      {cloudStatusLabel(cloudConnectionState)}
                    </span>
                  </button>
                  <IconButton
                    size="sm"
                    icon="refresh"
                    label="刷新数据"
                    loading={Boolean(syncingServer)}
                    disabled={Boolean(syncingServer || isBusy)}
                    onClick={() => onSyncServer?.()}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  className="wb-sync-bar"
                  aria-label="刷新服务端数据"
                  title={lastSyncedAt ? `上次同步 ${formatShortTime(lastSyncedAt)}` : '刷新服务端数据'}
                  aria-busy={syncingServer || undefined}
                  disabled={Boolean(syncingServer || isBusy)}
                  onClick={() => onSyncServer?.()}
                >
                  <Icon
                    name="refresh"
                    size={13}
                    className={syncingServer ? 'wb-spin' : undefined}
                  />
                  <span>
                    {syncingServer
                      ? '同步中…'
                      : lastSyncedAt
                        ? '已同步'
                        : '同步服务端'}
                  </span>
                </button>
              )}
            </div>
          </>
        )}
      </aside>

      <ConversationSidebarDialogs
        assistantId={assistantId}
        reqScope={reqScope}
        sortedGroups={sortedGroups}
        renamingConv={renamingConv}
        onCloseRename={() => setRenamingConv(null)}
        onConversationPatched={onConversationPatched}
        groupModalMode={groupModalMode}
        onCloseGroupModal={() => setGroupModalMode(null)}
        moveTarget={moveTarget}
        onCloseMoveModal={() => setMoveTarget(null)}
        deletingConvs={deletingConvs}
        onCloseDeleteConvs={() => setDeletingConvs(null)}
        onConversationsDeleted={(deletedIds, remaining) => {
          setSelectedIds((prev) => {
            const next = new Set(prev);
            for (const id of deletedIds) next.delete(id);
            return next;
          });
          onConversationsDeleted(deletedIds, remaining);
        }}
        deletingGroup={deletingGroup}
        onCloseDeleteGroup={() => setDeletingGroup(null)}
        conflictPrompt={conflictPrompt}
        forcingConflict={forcingConflict}
        onCloseConflict={() => setConflictPrompt(null)}
        onConfirmConflictForce={handleConfirmConflictForce}
      />

      <WorkspaceFileViewer
        entry={viewingEntry}
        initialMode={viewingInitialMode}
        gateway={gateway}
        scope={reqScope}
        onClose={() => {
          setViewingEntry(null);
          setViewingInitialMode(undefined);
        }}
        onSaved={(res) => {
          setFileDirsRefreshTrigger((prev) => ({
            dirs: [parentDirOf(res.path)],
            seq: (prev?.seq ?? 0) + 1,
          }));
        }}
        onRenamed={(oldPath, nextEntry) => {
          setViewingInitialMode(undefined);
          setViewingEntry(nextEntry);
          setFileDirsRefreshTrigger((prev) => ({
            dirs: [parentDirOf(oldPath), parentDirOf(nextEntry.path)],
            seq: (prev?.seq ?? 0) + 1,
          }));
        }}
        onCopied={(dir) => {
          setFileDirsRefreshTrigger((prev) => ({
            dirs: [dir],
            seq: (prev?.seq ?? 0) + 1,
          }));
        }}
        onDeleted={(deletedPath) => {
          setViewingEntry(null);
          setViewingInitialMode(undefined);
          setFileDirsRefreshTrigger((prev) => ({
            dirs: [parentDirOf(deletedPath)],
            seq: (prev?.seq ?? 0) + 1,
          }));
        }}
      />
    </>
  );
}
