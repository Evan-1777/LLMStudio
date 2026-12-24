import { useId, type CSSProperties, type PointerEventHandler } from 'react';

export interface PrecisionSliderProps {
  id?: string;
  label?: string;
  ariaLabel?: string;
  ariaValueText?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  /** Signed bidirectional fill origin (e.g. 0 for -100..+100). */
  zeroOrigin?: number;
  formatValue?: (value: number) => string;
  disabled?: boolean;
  className?: string;
  onChange: (value: number) => void;
  onReset?: () => void;
  onPointerDown?: PointerEventHandler<HTMLInputElement>;
  onPointerUp?: PointerEventHandler<HTMLInputElement>;
  onPointerCancel?: PointerEventHandler<HTMLInputElement>;
}

/**
 * Overall-capsule slider per ui-design-mono v0.4.0 (spec/01-foundations.md §7).
 * Uses a 12px outer capsule with 2px inner padding and an 8px fill bar without
 * any protruding thumb; optional detent mark shares the padded inner container
 * and hides automatically when within step / 2 of defaultValue.
 */
export function PrecisionSlider({
  id,
  label,
  ariaLabel,
  ariaValueText,
  value,
  min,
  max,
  step = 1,
  defaultValue,
  zeroOrigin,
  formatValue,
  disabled = false,
  className = '',
  onChange,
  onReset,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
}: PrecisionSliderProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const span = Math.max(max - min, Number.EPSILON);
  const clamped = Math.min(max, Math.max(min, value));
  const toPercent = (v: number) =>
    Math.min(100, Math.max(0, ((v - min) / span) * 100));

  const valuePct = toPercent(clamped);
  const hasOrigin = zeroOrigin !== undefined && zeroOrigin >= min && zeroOrigin <= max;
  const originPct = hasOrigin ? toPercent(zeroOrigin) : 0;
  const fillLeftPct = hasOrigin ? Math.min(originPct, valuePct) : 0;
  const fillWidthPct = hasOrigin ? Math.abs(valuePct - originPct) : valuePct;

  const hasDefault = defaultValue !== undefined && defaultValue >= min && defaultValue <= max;
  const atDefault = hasDefault && Math.abs(clamped - defaultValue) < step / 2;
  const detentPct = hasDefault ? toPercent(defaultValue) : 0;
  const canReset = !disabled && hasDefault && !atDefault;

  const handleReset = () => {
    if (!canReset || defaultValue === undefined) return;
    if (onReset) {
      onReset();
    } else {
      onChange(defaultValue);
    }
  };

  const displayText = formatValue ? formatValue(clamped) : String(clamped);
  const fillStyle: CSSProperties = {
    left: `${fillLeftPct}%`,
    width: `${fillWidthPct}%`,
  };
  const detentStyle: CSSProperties = {
    left: `${detentPct}%`,
  };

  return (
    <div
      className={`ui-pslider ${disabled ? 'ui-pslider--disabled' : ''} ${className}`.trim()}
    >
      {label || formatValue ? (
        <div className="ui-pslider__head">
          {label ? (
            <label className="ui-pslider__label" htmlFor={inputId}>
              {label}
            </label>
          ) : (
            <span />
          )}
          <button
            type="button"
            className="ui-pslider__value"
            disabled={!canReset}
            title={canReset ? '重置默认值' : undefined}
            onClick={handleReset}
            onDoubleClick={handleReset}
          >
            {displayText}
          </button>
        </div>
      ) : null}

      <div
        className="ui-pslider__control"
        onDoubleClick={handleReset}
      >
        <div className="ui-pslider__capsule" aria-hidden="true">
          <div className="ui-pslider__inner">
            <div className="ui-pslider__fill" style={fillStyle} />
            {hasDefault && !atDefault ? (
              <span className="ui-pslider__detent" style={detentStyle} />
            ) : null}
          </div>
        </div>
        <input
          id={inputId}
          type="range"
          className="ui-pslider__input"
          min={min}
          max={max}
          step={step}
          value={clamped}
          aria-label={ariaLabel ?? label}
          aria-valuetext={ariaValueText ?? displayText}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.currentTarget.value))}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        />
      </div>
    </div>
  );
}
