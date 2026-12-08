import { useMemo, useState } from 'react';
import { Icon, IconButton, Popover } from '../../components/ui';
import type { Message } from '../../core/types';
import {
  resolveActivePathSideRefs,
  resolveSideRefMaterials,
  type ResolvedMessageSideRefs,
} from './conversationGraph';

export interface MessageSideRefBadgeProps {
  message: Message;
  allMessages: readonly Message[];
  activePathMessages?: readonly Message[];
  resolvedMaterials?: ResolvedMessageSideRefs | null;
  align?: 'start' | 'end';
  disabled?: boolean;
  onOpenGraphNode?: (nodeId: string) => void;
  onRemoveSideRef?: (targetMessageId: string, sourceMessageId: string) => Promise<void>;
}

export function MessageSideRefBadge({
  message,
  allMessages,
  activePathMessages,
  resolvedMaterials,
  align = 'start',
  disabled = false,
  onOpenGraphNode,
  onRemoveSideRef,
}: MessageSideRefBadgeProps) {
  const [open, setOpen] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const refs = message.graphMeta?.sideRefs;
  const resolved = useMemo(() => {
    if (!refs?.length) return null;
    if (resolvedMaterials) return resolvedMaterials;
    if (activePathMessages?.length) {
      return resolveActivePathSideRefs(allMessages, activePathMessages).get(message.id) ?? null;
    }
    return resolveSideRefMaterials(allMessages, message);
  }, [activePathMessages, allMessages, message, refs, resolvedMaterials]);

  if (!refs?.length || !resolved) return null;

  const hasAnyContent = resolved.branches.some((b) => b.preview.length > 0);
  const count = resolved.branches.length;
  const nodeCount = resolved.branches.filter((b) => b.scope === 'node').length;
  const allNodes = nodeCount === count;
  const { totalAdded, totalDeduped } = resolved;
  const allCovered = totalDeduped > 0 && totalAdded === 0;
  const hasDeduped = totalDeduped > 0;
  const baseLabel = allNodes
    ? count > 1
      ? `参考节点 ×${count}`
      : '参考节点'
    : count > 1
      ? `参考分支 ×${count}`
      : '参考分支';
  const ariaLabel = hasDeduped
    ? allCovered
      ? `${baseLabel}（已全部去重，上文已去重 ${totalDeduped} 条）`
      : `${baseLabel}（本次新增 ${totalAdded} 条，上文已去重 ${totalDeduped} 条）`
    : baseLabel;

  const pillClasses = [
    'wb-sideref-pill',
    !hasAnyContent ? 'wb-sideref-pill--empty' : '',
    allCovered ? 'wb-sideref-badge--covered' : '',
    hasDeduped && !allCovered ? 'wb-sideref-pill--partial' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={`wb-sideref-row${align === 'end' ? ' wb-sideref-row--end' : ''}`}
      data-sideref-count={count}
      data-sideref-added={totalAdded}
      data-sideref-deduped={totalDeduped}
    >
      <Popover
        open={open}
        onOpenChange={setOpen}
        side="top"
        align={align}
        contentProps={{
          'aria-label': '侧边参考分支',
        }}
        trigger={
          <button
            type="button"
            className={pillClasses}
            aria-label={ariaLabel}
            aria-expanded={open}
            title={ariaLabel}
          >
            <Icon name={allNodes ? 'nodeSideLink' : 'sideLink'} size={13} />
            <span>{count > 1 ? String(count) : allNodes ? '参考节点' : '参考分支'}</span>
            {allCovered ? (
              <span className="wb-sideref-pill__status">已全部去重</span>
            ) : hasDeduped ? (
              <span className="wb-sideref-pill__counts">
                新增 {totalAdded} · 去重 {totalDeduped}
              </span>
            ) : null}
          </button>
        }
      >
        <div className="wb-sideref-list wb-sideref-popover">
          {(hasDeduped || count > 1 || totalAdded > 0) && (
            <div className="wb-sideref-summary">
              <span className="wb-sideref-summary__badge wb-sideref-summary__badge--added">
                本次新增 {totalAdded} 条
              </span>
              {hasDeduped && (
                <span className="wb-sideref-summary__badge wb-sideref-summary__badge--deduped">
                  上文已去重 {totalDeduped} 条
                </span>
              )}
              {allCovered && (
                <span className="wb-sideref-summary__badge wb-sideref-summary__badge--covered">
                  已全部去重
                </span>
              )}
            </div>
          )}
          {resolved.branches.map((branch, index) => {
            const srcId = branch.ref.sourceMessageId;
            const busyThis = removingId === srcId;
            const isNode = branch.scope === 'node';
            const branchCovered = branch.addedCount === 0 && branch.dedupedCount > 0;
            const roleLabel = branch.sourceMessage?.role === 'user' ? '用户消息' : '助手消息';
            return (
              <div
                key={srcId}
                className={`wb-sideref-card${branchCovered ? ' wb-sideref-card--covered' : ''}`}
              >
                <div className="wb-sideref-card__head">
                  <span className="wb-sideref-card__meta">
                    <Icon name={isNode ? 'nodeSideLink' : 'sideLink'} size={13} />
                    <span>
                      {isNode
                        ? '单节点'
                        : count > 1
                          ? `分支 ${index + 1}`
                          : '参考分支'}
                    </span>
                    <span className="wb-sideref-card__count">
                      {isNode ? (
                        <>
                          {branch.messages.length > 0 && <span>{roleLabel}</span>}
                          <span className="wb-sideref-card__tag wb-sideref-card__tag--added">
                            本次新增 {branch.addedCount} 条
                          </span>
                          <span className="wb-sideref-card__tag wb-sideref-card__tag--deduped">
                            上文已去重 {branch.dedupedCount} 条
                          </span>
                        </>
                      ) : branch.messages.length > 0 ? (
                        <>
                          <span className="wb-sideref-card__tag wb-sideref-card__tag--added">
                            本次新增 {branch.addedCount} 条
                          </span>
                          <span className="wb-sideref-card__tag wb-sideref-card__tag--deduped">
                            上文已去重 {branch.dedupedCount} 条
                          </span>
                        </>
                      ) : (
                        <>
                          <span>暂无助手回复</span>
                          <span className="wb-sideref-card__tag">本次新增 0 条</span>
                          <span className="wb-sideref-card__tag">上文已去重 0 条</span>
                        </>
                      )}
                    </span>
                  </span>
                  <div className="wb-sideref-card__actions">
                    {onOpenGraphNode && (
                      <IconButton
                        icon="mindMap"
                        label="在缩略图中查看"
                        size="sm"
                        onClick={() => {
                          setOpen(false);
                          onOpenGraphNode(srcId);
                        }}
                      />
                    )}
                    {onRemoveSideRef && (
                      <IconButton
                        icon="unlink"
                        label="断开接入"
                        size="sm"
                        tone="danger"
                        disabled={disabled || busyThis}
                        loading={busyThis}
                        onClick={() => {
                          setRemovingId(srcId);
                          void onRemoveSideRef(message.id, srcId).finally(() => {
                            setRemovingId((cur) => (cur === srcId ? null : cur));
                          });
                        }}
                      />
                    )}
                  </div>
                </div>
                {branch.preview ? (
                  <div className="wb-sideref-card__body">{branch.preview}</div>
                ) : (
                  <div className="wb-sideref-card__empty">
                    {isNode ? '暂无文本内容' : '暂无助手回复'}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Popover>
    </div>
  );
}
