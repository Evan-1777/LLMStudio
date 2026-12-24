import type { ReactNode } from 'react';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';

export function LoadingSpinner({
  label,
  size = 'md',
}: {
  label?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <span
      role="status"
      aria-label={!label ? '加载中' : undefined}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
    >
      <span
        className={`ui-spinner ${size === 'sm' ? 'ui-spinner--sm' : ''}`.trim()}
        aria-hidden="true"
      />
      {label ? (
        <span style={{ fontSize: 13, color: 'var(--ui-text-secondary)' }}>
          {label}
        </span>
      ) : null}
    </span>
  );
}

export function SkeletonLine({
  width = '100%',
  height = 14,
}: {
  width?: string | number;
  height?: number;
}) {
  return (
    <span
      className="ui-skeleton"
      aria-hidden="true"
      style={{ width, height }}
    />
  );
}

export function SkeletonList({
  rows = 4,
  rowHeight = 40,
  label = '加载中',
}: {
  rows?: number;
  rowHeight?: number;
  label?: string;
}) {
  const widths = ['78%', '62%', '86%', '54%', '72%', '68%'];
  return (
    <div
      className="ui-skeleton-list"
      role="status"
      aria-label={label}
      aria-busy="true"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="ui-skeleton-row"
          style={{ minHeight: rowHeight }}
        >
          <span className="ui-skeleton" style={{ width: widths[i % widths.length], height: 12 }} />
          {rowHeight >= 48 ? (
            <span className="ui-skeleton" style={{ width: '42%', height: 10 }} />
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  action,
}: {
  icon?: IconName;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="ui-empty-state">
      {icon ? <Icon name={icon} size={24} className="ui-empty-state__icon" /> : null}
      <h2 className="ui-empty-state__title">{title}</h2>
      {action}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
  action,
}: {
  message: string;
  onRetry?: () => void;
  action?: ReactNode;
}) {
  return (
    <div className="ui-banner-error" role="alert">
      <span className="ui-banner-error__text">
        <Icon name="warning" size={16} />
        <span>{message}</span>
      </span>
      <span className="ui-banner-error__actions">
        {onRetry ? (
          <Button size="sm" variant="ghost" onClick={onRetry}>
            重试
          </Button>
        ) : null}
        {action}
      </span>
    </div>
  );
}
