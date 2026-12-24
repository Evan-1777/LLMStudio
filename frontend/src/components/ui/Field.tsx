import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

export interface FieldProps {
  label: string;
  htmlFor?: string;
  error?: string | null;
  children: ReactNode;
}

export function Field({ label, htmlFor, error, children }: FieldProps) {
  return (
    <div className="ui-field">
      <label className="ui-field__label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error ? (
        <span className="ui-field__error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  ref?: Ref<HTMLInputElement>;
  compact?: boolean;
}

export function Input({ ref, compact = false, className = '', ...rest }: InputProps) {
  return (
    <input
      ref={ref}
      className={`ui-input ${compact ? 'ui-input--sm' : ''} ${className}`.trim()}
      {...rest}
    />
  );
}

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {}

export function Textarea({ className = '', ...rest }: TextareaProps) {
  return <textarea className={`ui-textarea ${className}`.trim()} {...rest} />;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  compact?: boolean;
}

export function Select({ compact = false, className = '', ...rest }: SelectProps) {
  return (
    <select
      className={`ui-select ${compact ? 'ui-select--sm' : ''} ${className}`.trim()}
      {...rest}
    />
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
  iconOnly?: boolean;
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
}

/**
 * Sliding capsule switcher (spec/01-foundations.md §7 CapsuleTabs).
 * Rail height 28px, padding 2px, radius 8px; item & thumb height 24px, radius 6px.
 * Uses a single sliding indicator with a 1px --ui-control-switcher-outline
 * contour (no underline, no full pill).
 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  disabled = false,
  className = '',
  fullWidthOnCompact = false,
}: {
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (next: T) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
  fullWidthOnCompact?: boolean;
}) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  const [ready, setReady] = useState(false);

  const measure = useCallback(() => {
    const activeEl = itemRefs.current.get(value);
    if (!activeEl || activeEl.offsetWidth === 0) {
      setThumb(null);
      return;
    }
    setThumb({ left: activeEl.offsetLeft, width: activeEl.offsetWidth });
  }, [value]);

  useLayoutEffect(() => {
    measure();
    if (!ready) {
      const id = requestAnimationFrame(() => setReady(true));
      return () => cancelAnimationFrame(id);
    }
    return undefined;
  }, [measure, options.length, ready]);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => measure());
    obs.observe(rail);
    for (const el of itemRefs.current.values()) {
      obs.observe(el);
    }
    return () => obs.disconnect();
  }, [measure, options]);

  const setItemRef = (optValue: string, el: HTMLButtonElement | null) => {
    if (el) {
      itemRefs.current.set(optValue, el);
    } else {
      itemRefs.current.delete(optValue);
    }
  };

  return (
    <div
      ref={railRef}
      className={`ui-capsule-tabs ${fullWidthOnCompact ? 'ui-capsule-tabs--compact-fill' : ''} ${className}`.trim()}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {thumb ? (
        <span
          aria-hidden="true"
          className={`ui-capsule-tabs__thumb ${ready ? 'ui-capsule-tabs__thumb--animate' : ''}`.trim()}
          style={{
            width: `${thumb.width}px`,
            transform: `translateX(${thumb.left - 2}px)`,
          }}
        />
      ) : null}
      {options.map((opt) => {
        const active = opt.value === value;
        const hasCount = typeof opt.count === 'number';
        const isIconOnly = opt.iconOnly ?? (typeof opt.label !== 'string' && !hasCount);
        return (
          <button
            key={opt.value}
            ref={(el) => setItemRef(opt.value, el)}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={opt.ariaLabel}
            title={opt.title ?? opt.ariaLabel}
            className={`ui-capsule-tabs__item ${active ? 'ui-capsule-tabs__item--active' : ''} ${!thumb && active ? 'ui-capsule-tabs__item--fallback-active' : ''} ${isIconOnly ? 'ui-capsule-tabs__item--icon' : ''}`.trim()}
            disabled={disabled || opt.disabled}
            onClick={() => onChange(opt.value)}
          >
            <span className="ui-capsule-tabs__label">{opt.label}</span>
            {hasCount ? (
              <span className="ui-capsule-tabs__count">{opt.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export const CapsuleTabs = SegmentedControl;
