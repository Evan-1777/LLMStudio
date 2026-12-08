import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { useApp } from '../../app/AppProvider';
import { ErrorBanner, Input, LoadingSpinner, SegmentedControl, Switch } from '../../components/ui';
import type { GatewayClient } from '../../core/gateway';
import { getAgentModeVisible, setAgentModeVisible } from '../../core/settings';
import type { AgentSettings, AgentSettingsPatch, ConversationMode, TopicScope } from '../../core/types';
import { AgentDirectoryControl } from '../agent/AgentDirectoryControl';

const TOOL_LABELS = {
  read: '读取文件', ls: '列出目录', find: '查找文件', grep: '搜索文本',
  write: '写入文件', edit: '编辑文件', bash: '执行命令', skill: '调用技能',
  schedule: '定时任务',
} as const;

export function AgentPage() {
  const { gateway, isDesktop, connectionEpoch, cloudConnectionState, settings, updatePreferences, toast } = useApp();
  const [scope, setScope] = useState<TopicScope>('local');
  const [visible, setVisible] = useState(getAgentModeVisible);
  const [savingDefaultMode, setSavingDefaultMode] = useState(false);
  const selectedScope = isDesktop ? scope : undefined;

  const changeDefaultTopicMode = async (next: ConversationMode) => {
    if (savingDefaultMode || settings.defaultTopicMode === next) return;
    setSavingDefaultMode(true);
    try {
      const result = await updatePreferences({ defaultTopicMode: next });
      if (!result.ok) {
        toast('默认话题模式保存失败：' + (result.error ?? ''), 'error');
      }
    } finally {
      setSavingDefaultMode(false);
    }
  };
  return (
    <div className="st-scroll">
      <div className="st-container">
        <h2 className="st-section-title">Agent</h2>
        <section>
          <h3 className="st-subhead">工作台</h3>
          <div className="st-group">
            <div className="st-row--inline">
              <span className="st-row__label--plain">显示模式切换</span>
              <Switch label="显示模式切换" checked={visible} onCheckedChange={(next) => { setAgentModeVisible(next); setVisible(next); }} />
            </div>
            <div className="st-row--inline">
              <span className="st-row__label--plain">默认新建话题</span>
              <SegmentedControl<ConversationMode>
                value={settings.defaultTopicMode}
                ariaLabel="默认新建话题"
                disabled={savingDefaultMode}
                options={[{ value: 'chat', label: '对话' }, { value: 'agent', label: 'Agent' }]}
                onChange={(next) => void changeDefaultTopicMode(next)}
              />
            </div>
            {isDesktop && <div className="st-row--inline">
              <span className="st-row__label--plain">执行端</span>
              <SegmentedControl<TopicScope> value={scope} ariaLabel="执行端" onChange={setScope}
                options={[{ value: 'local', label: '本机' }, { value: 'cloud', label: '网关' }]} />
            </div>}
          </div>
        </section>
        {isDesktop && scope === 'cloud' && cloudConnectionState === 'disconnected'
          ? <p role="status" className="st-subtitle">网关未连接</p>
          : <AgentEndpointSettings key={connectionEpoch + ':' + (selectedScope ?? 'gateway')} gateway={gateway} scope={selectedScope} />}
      </div>
    </div>
  );
}

const MAX_COMMAND_TIMEOUT_SECONDS = 86400;

const TIMEOUT_PRESETS: readonly { value: number; label: string }[] = [
  { value: 30, label: '30 秒' },
  { value: 120, label: '120 秒' },
  { value: 300, label: '300 秒' },
  { value: 600, label: '600 秒' },
  { value: 0, label: '不限时' },
];

function parseTimeoutInput(
  raw: string,
): { valid: true; value: number } | { valid: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) {
    return { valid: false, error: '请输入 0 到 86400 之间的整数秒数（0 表示不限时）' };
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_COMMAND_TIMEOUT_SECONDS) {
    return { valid: false, error: '请输入 0 到 86400 之间的整数秒数（0 表示不限时）' };
  }
  return { valid: true, value: parsed };
}

function applyOptimisticPatch(current: AgentSettings, patch: AgentSettingsPatch): AgentSettings {
  return {
    ...current,
    ...(patch.defaultDirectory !== undefined
      ? {
          directory: {
            ...current.directory,
            path: patch.defaultDirectory,
            status: patch.defaultDirectory ? 'ready' : 'unset',
          },
        }
      : {}),
    ...(patch.allowedTools !== undefined ? { allowedTools: patch.allowedTools } : {}),
    ...(patch.injectAgentMd !== undefined ? { injectAgentMd: patch.injectAgentMd } : {}),
    ...(patch.markdownVisualRender !== undefined ? { markdownVisualRender: patch.markdownVisualRender } : {}),
    ...(patch.commandTimeoutSeconds !== undefined ? { commandTimeoutSeconds: patch.commandTimeoutSeconds } : {}),
  };
}

function AgentEndpointSettings({ gateway, scope }: { gateway: GatewayClient; scope?: TopicScope }) {
  const [settings, setSettings] = useState<AgentSettings | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [savingCount, setSavingCount] = useState(0);
  const [timeoutInput, setTimeoutInput] = useState('120');
  const [timeoutError, setTimeoutError] = useState('');
  const timeoutInputId = useId();

  const mountedRef = useRef(true);
  const latestSettingsRef = useRef<AgentSettings | null>(null);
  const latestDraftRef = useRef('120');
  const draftDirtyRef = useRef(false);
  const inFlightCountRef = useRef(0);
  const queueTailRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const ctrl = new AbortController();
    void gateway.getAgentSettings(scope, ctrl.signal).then(
      (next) => {
        if (ctrl.signal.aborted || !mountedRef.current) return;
        latestSettingsRef.current = next;
        setSettings(next);
        if (!draftDirtyRef.current) {
          const formatted = String(next.commandTimeoutSeconds);
          latestDraftRef.current = formatted;
          setTimeoutInput(formatted);
          setTimeoutError('');
        }
      },
      () => {
        if (!ctrl.signal.aborted && mountedRef.current) setError('无法读取 Agent 设置');
      },
    );
    return () => ctrl.abort();
  }, [attempt, gateway, scope]);

  const enqueueSave = useCallback(
    (patch: AgentSettingsPatch, callerSignal?: AbortSignal): Promise<void> => {
      const execute = async () => {
        if (callerSignal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const prev = latestSettingsRef.current;
        if (prev) {
          const optimistic = applyOptimisticPatch(prev, patch);
          latestSettingsRef.current = optimistic;
          if (mountedRef.current) {
            setSettings(optimistic);
            if (patch.commandTimeoutSeconds !== undefined) {
              const s = String(patch.commandTimeoutSeconds);
              latestDraftRef.current = s;
              draftDirtyRef.current = false;
              setTimeoutInput(s);
              setTimeoutError('');
            }
          }
        }
        const reqCtrl = new AbortController();
        const abort = () => reqCtrl.abort();
        callerSignal?.addEventListener('abort', abort, { once: true });
        if (mountedRef.current) setError('');
        try {
          const next = await gateway.updateAgentSettings(patch, scope, reqCtrl.signal);
          if (next && typeof next === 'object') {
            latestSettingsRef.current = next;
            if (mountedRef.current) {
              setSettings(next);
              if (!draftDirtyRef.current) {
                const s = String(next.commandTimeoutSeconds);
                latestDraftRef.current = s;
                setTimeoutInput(s);
              }
            }
          }
        } catch (err) {
          if (prev) {
            latestSettingsRef.current = prev;
            if (mountedRef.current) {
              setSettings(prev);
              if (patch.commandTimeoutSeconds !== undefined && !draftDirtyRef.current) {
                const s = String(prev.commandTimeoutSeconds);
                latestDraftRef.current = s;
                setTimeoutInput(s);
              }
            }
          }
          if (callerSignal) throw err;
          if (mountedRef.current && !reqCtrl.signal.aborted) setError('无法保存 Agent 设置');
        } finally {
          callerSignal?.removeEventListener('abort', abort);
        }
      };

      const startImmediately = inFlightCountRef.current === 0;
      inFlightCountRef.current += 1;
      if (mountedRef.current) setSavingCount((c) => c + 1);

      const runPromise = startImmediately
        ? execute()
        : queueTailRef.current.then(execute, execute);

      const settled = runPromise.finally(() => {
        inFlightCountRef.current -= 1;
        if (mountedRef.current) setSavingCount((c) => Math.max(0, c - 1));
      });
      queueTailRef.current = settled.catch(() => {});
      return settled;
    },
    [gateway, scope],
  );

  // Flush any valid uncommitted timeout draft when switching scope or navigating away;
  // deliberately do NOT abort queued PATCH requests on unmount so rapid edits persist.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (!draftDirtyRef.current) return;
      const parsed = parseTimeoutInput(latestDraftRef.current);
      const current = latestSettingsRef.current;
      if (parsed.valid && current && parsed.value !== current.commandTimeoutSeconds) {
        draftDirtyRef.current = false;
        void enqueueSave({ commandTimeoutSeconds: parsed.value });
      }
    };
  }, [enqueueSave]);

  if (!settings) {
    return error
      ? <ErrorBanner message={error} onRetry={() => { setError(''); setAttempt((n) => n + 1); }} />
      : <LoadingSpinner label="读取 Agent 设置" />;
  }

  const busy = savingCount > 0;
  const skills = settings.skills ?? [];

  const handleTimeoutChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    latestDraftRef.current = raw;
    draftDirtyRef.current = true;
    setTimeoutInput(raw);
    const parsed = parseTimeoutInput(raw);
    setTimeoutError(parsed.valid ? '' : parsed.error);
  };

  const commitTimeoutDraft = () => {
    if (!draftDirtyRef.current) return;
    const parsed = parseTimeoutInput(latestDraftRef.current);
    if (!parsed.valid) {
      setTimeoutError(parsed.error);
      return;
    }
    draftDirtyRef.current = false;
    const normalizedStr = String(parsed.value);
    latestDraftRef.current = normalizedStr;
    setTimeoutInput(normalizedStr);
    setTimeoutError('');
    if (latestSettingsRef.current && parsed.value !== latestSettingsRef.current.commandTimeoutSeconds) {
      void enqueueSave({ commandTimeoutSeconds: parsed.value });
    }
  };

  const selectTimeoutPreset = (seconds: number) => {
    const nextStr = String(seconds);
    draftDirtyRef.current = false;
    latestDraftRef.current = nextStr;
    setTimeoutInput(nextStr);
    setTimeoutError('');
    if (latestSettingsRef.current?.commandTimeoutSeconds !== seconds) {
      void enqueueSave({ commandTimeoutSeconds: seconds });
    }
  };

  return (
    <>
      {error && <ErrorBanner message={error} />}
      <section>
        <h3 className="st-subhead">工作目录</h3>
        <div className="st-group">
          <div className="st-row--inline st-agent-directory-row">
            <span className="st-row__label--plain">默认目录</span>
            <AgentDirectoryControl gateway={gateway} scope={scope} directory={settings.directory}
              resetLabel={scope !== 'local' && settings.directory.path !== '.' ? '重置到工作区根目录' : undefined}
              onChoose={(path, signal) => enqueueSave({ defaultDirectory: path }, signal)} />
          </div>
        </div>
      </section>
      <section>
        <h3 className="st-subhead">工作区与上下文</h3>
        <div className="st-group" aria-busy={busy || undefined}>
          <div className="st-row--inline">
            <span className="st-row__label--plain">注入目录 AGENT.md</span>
            <Switch label="注入目录 AGENT.md" checked={settings.injectAgentMd}
              onCheckedChange={(next) => void enqueueSave({ injectAgentMd: next })} />
          </div>
          {scope !== 'local' && (
            <div className="st-row--inline">
              <span className="st-row__label--plain">工作区 Markdown 可视化渲染</span>
              <Switch label="工作区 Markdown 可视化渲染" checked={settings.markdownVisualRender}
                onCheckedChange={(next) => void enqueueSave({ markdownVisualRender: next })} />
            </div>
          )}
        </div>
      </section>
      <section>
        <div className="st-agent-section-head">
          <h3 className="st-subhead">命令执行</h3>
          <span className="st-agent-timeout-badge" data-testid="agent-timeout-badge">
            {settings.commandTimeoutSeconds === 0 ? '不限时' : `${settings.commandTimeoutSeconds} 秒`}
          </span>
        </div>
        <div className="st-group" aria-busy={busy || undefined}>
          <div className="st-row st-agent-timeout-row">
            <label className="st-row__label" htmlFor={timeoutInputId}>默认超时</label>
            <div className="st-row__control st-agent-timeout-controls">
              <div className="st-agent-presets" role="group" aria-label="命令超时快捷档位">
                {TIMEOUT_PRESETS.map((preset) => {
                  const active = settings.commandTimeoutSeconds === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      className={`st-agent-preset${active ? ' st-agent-preset--active' : ''}`}
                      aria-pressed={active}
                      onClick={() => selectTimeoutPreset(preset.value)}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <div className="st-agent-custom-timeout">
                <Input
                  id={timeoutInputId}
                  type="text"
                  inputMode="numeric"
                  aria-label="自定义命令超时秒数"
                  aria-invalid={timeoutError ? true : undefined}
                  value={timeoutInput}
                  onChange={handleTimeoutChange}
                  onBlur={commitTimeoutDraft}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitTimeoutDraft();
                    }
                  }}
                  style={{ width: 112 }}
                />
                <span className="st-agent-timeout-unit">秒</span>
              </div>
              <p className="st-agent-timeout-hint">
                可输入 0–86400 秒（0 表示不限时）；工具请求超出此上限时将按该上限执行。
              </p>
              {timeoutError && (
                <span className="ui-field__error" role="alert">{timeoutError}</span>
              )}
            </div>
          </div>
        </div>
      </section>
      <section>
        <h3 className="st-subhead">工具授权</h3>
        <div className="st-group" aria-busy={busy || undefined}>
          {Object.entries(TOOL_LABELS)
            .filter(([tool]) => tool === 'bash' || settings.availableTools.includes(tool) || settings.allowedTools.includes(tool))
            .map(([tool, label]) => {
              const allowed = settings.allowedTools.includes(tool);
              const available = settings.availableTools.includes(tool);
              return (
                <div className="st-row--inline" key={tool}>
                  <span className="st-row__label--plain">{label}</span>
                  <div className="st-agent-tool-control">
                    {!available && <span className="st-subtitle">不可用</span>}
                    <Switch label={label} checked={allowed} disabled={!available && !allowed}
                      onCheckedChange={(next) => {
                        const baseTools = latestSettingsRef.current?.allowedTools ?? settings.allowedTools;
                        const updated = next
                          ? Array.from(new Set([...baseTools, tool]))
                          : baseTools.filter((name) => name !== tool);
                        void enqueueSave({ allowedTools: updated });
                      }} />
                  </div>
                </div>
              );
            })}
        </div>
      </section>
      {skills.length > 0 && (
        <section>
          <h3 className="st-subhead">目录技能</h3>
          <div className="st-group">
            {skills.map((skill) => (
              <div className="st-row--inline st-agent-skill" key={skill.path}>
                <span className="st-agent-skill__name" title={skill.path}>{skill.name}</span>
                {skill.description && (
                  <span className="st-agent-skill__desc" title={skill.description}>{skill.description}</span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
