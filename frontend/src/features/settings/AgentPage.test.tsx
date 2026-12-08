import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { AgentSettings } from '../../core/types';
import { AgentPage } from './AgentPage';

const mocked = vi.hoisted(() => ({
  getAgentSettings: vi.fn(), updateAgentSettings: vi.fn(), listAgentDirectories: vi.fn(),
  pickDirectory: vi.fn(), updatePreferences: vi.fn(), toast: vi.fn(),
}));
vi.mock('../../app/AppProvider', () => ({ useApp: () => ({
  gateway: mocked, isDesktop: true, connectionEpoch: 1, cloudConnectionState: 'connected',
  settings: { defaultTopicMode: 'chat' }, updatePreferences: mocked.updatePreferences, toast: mocked.toast,
}) }));
vi.mock('../../core/desktop', () => ({ pickDesktopDirectory: mocked.pickDirectory }));

afterEach(() => vi.resetAllMocks());

it('persists the default new-topic mode from the workbench section', async () => {
  const user = userEvent.setup();
  mocked.getAgentSettings.mockResolvedValue({
    directory: { path: 'C:/local', status: 'ready' },
    allowedTools: [],
    availableTools: ['read'],
    injectAgentMd: true,
    markdownVisualRender: false,
    commandTimeoutSeconds: 120,
    skills: [],
  });
  mocked.updatePreferences.mockResolvedValue({ ok: true });
  render(<AgentPage />);
  await user.click(screen.getByRole('radio', { name: 'Agent' }));
  expect(mocked.updatePreferences).toHaveBeenCalledWith({ defaultTopicMode: 'agent' });
  expect(mocked.toast).not.toHaveBeenCalled();
});

it('opens native picker only for local settings and drops results from the previous scope', async () => {
  const user = userEvent.setup();
  const local: AgentSettings = {
    directory: { path: 'C:/local', status: 'ready' },
    allowedTools: [],
    availableTools: ['read', 'skill'],
    injectAgentMd: true,
    markdownVisualRender: false,
    commandTimeoutSeconds: 120,
    skills: [],
  };
  const cloud: AgentSettings = {
    directory: { path: 'remote', status: 'ready' },
    allowedTools: ['read'],
    availableTools: ['read', 'skill', 'schedule'],
    injectAgentMd: false,
    markdownVisualRender: true,
    commandTimeoutSeconds: 120,
    skills: [{ name: 'deploy-check', description: 'Verify deployment', path: '.agent/skills/deploy-check/SKILL.md' }],
  };
  mocked.getAgentSettings.mockImplementation((scope) => Promise.resolve(scope === 'local' ? local : cloud));
  mocked.listAgentDirectories.mockResolvedValue({ path: 'remote', directories: [] });
  mocked.pickDirectory.mockResolvedValueOnce('').mockResolvedValueOnce('C:/chosen');
  let resolveLocal!: (next: AgentSettings) => void;
  mocked.updateAgentSettings.mockImplementation(() => new Promise((resolve) => { resolveLocal = resolve; }));

  render(<AgentPage />);
  await screen.findByText('C:/local');
  expect(screen.getByRole('switch', { name: '注入目录 AGENT.md' })).toBeChecked();
  expect(screen.queryByRole('switch', { name: '工作区 Markdown 可视化渲染' })).not.toBeInTheDocument();
  expect(screen.queryByRole('switch', { name: '定时任务' })).not.toBeInTheDocument();
  expect(screen.queryByText('目录技能')).not.toBeInTheDocument();

  const choose = () => screen.getByRole('button', { name: '选择工作目录' });
  await user.click(choose());
  expect(mocked.pickDirectory).toHaveBeenCalledWith('C:/local');
  expect(mocked.updateAgentSettings).not.toHaveBeenCalled();
  await user.click(choose());
  expect(mocked.updateAgentSettings).toHaveBeenCalledWith({ defaultDirectory: 'C:/chosen' }, 'local', expect.any(AbortSignal));

  await user.click(screen.getByRole('radio', { name: '网关' }));
  await screen.findByText('remote');
  await act(async () => { resolveLocal({ ...local, directory: { path: 'C:/chosen', status: 'ready' } }); });
  expect(screen.queryByText('C:/chosen')).not.toBeInTheDocument();
  expect(screen.getByRole('switch', { name: '读取文件' })).toBeChecked();
  expect(screen.getByRole('switch', { name: '定时任务' })).not.toBeChecked();
  expect(screen.getByRole('switch', { name: '注入目录 AGENT.md' })).not.toBeChecked();
  expect(screen.getByRole('switch', { name: '工作区 Markdown 可视化渲染' })).toBeChecked();
  expect(screen.getByText('目录技能')).toBeInTheDocument();
  expect(screen.getByText('deploy-check')).toBeInTheDocument();
  expect(screen.getByText('Verify deployment')).toBeInTheDocument();

  await user.click(choose());
  const dialog = await screen.findByRole('dialog', { name: '选择工作目录' });
  expect(await within(dialog).findByText('没有子目录')).toBeVisible();
  expect(mocked.listAgentDirectories).toHaveBeenCalledWith('remote', 'cloud', expect.any(AbortSignal));
  await user.keyboard('{Escape}');
  expect(mocked.pickDirectory).toHaveBeenCalledTimes(2);
  expect(mocked.updateAgentSettings).toHaveBeenCalledTimes(1);
});

it('toggles injectAgentMd, markdownVisualRender, skill tool and rolls back on failure', async () => {
  const user = userEvent.setup();
  const base: AgentSettings = {
    directory: { path: 'remote', status: 'ready' },
    allowedTools: ['read'],
    availableTools: ['read', 'skill'],
    injectAgentMd: true,
    markdownVisualRender: false,
    commandTimeoutSeconds: 120,
    skills: [],
  };
  mocked.getAgentSettings.mockResolvedValue(base);
  mocked.updateAgentSettings
    .mockResolvedValueOnce({ ...base, injectAgentMd: false })
    .mockResolvedValueOnce({ ...base, injectAgentMd: false, markdownVisualRender: true })
    .mockRejectedValueOnce(new Error('boom'))
    .mockResolvedValueOnce({ ...base, injectAgentMd: false, markdownVisualRender: true, allowedTools: ['read', 'skill'] });

  render(<AgentPage />);
  await user.click(await screen.findByRole('radio', { name: '网关' }));
  await screen.findByText('remote');

  await user.click(screen.getByRole('switch', { name: '注入目录 AGENT.md' }));
  expect(mocked.updateAgentSettings).toHaveBeenLastCalledWith({ injectAgentMd: false }, 'cloud', expect.any(AbortSignal));
  expect(screen.getByRole('switch', { name: '注入目录 AGENT.md' })).not.toBeChecked();

  await user.click(screen.getByRole('switch', { name: '工作区 Markdown 可视化渲染' }));
  expect(mocked.updateAgentSettings).toHaveBeenLastCalledWith({ markdownVisualRender: true }, 'cloud', expect.any(AbortSignal));
  expect(screen.getByRole('switch', { name: '工作区 Markdown 可视化渲染' })).toBeChecked();

  await user.click(screen.getByRole('switch', { name: '调用技能' }));
  expect(await screen.findByText('无法保存 Agent 设置')).toBeVisible();
  expect(screen.getByRole('switch', { name: '调用技能' })).not.toBeChecked();

  await user.click(screen.getByRole('switch', { name: '调用技能' }));
  expect(mocked.updateAgentSettings).toHaveBeenLastCalledWith({ allowedTools: ['read', 'skill'] }, 'cloud', expect.any(AbortSignal));
  expect(screen.getByRole('switch', { name: '调用技能' })).toBeChecked();
});

it('configures independent local/cloud command timeouts, validates custom input, serializes rapid clicks, and flushes valid draft on unmount', async () => {
  const user = userEvent.setup();
  let localState: AgentSettings = {
    directory: { path: 'C:/local', status: 'ready' },
    allowedTools: ['bash'],
    availableTools: ['bash'],
    injectAgentMd: true,
    markdownVisualRender: false,
    commandTimeoutSeconds: 120,
    skills: [],
  };
  let cloudState: AgentSettings = {
    directory: { path: '.', status: 'ready' },
    allowedTools: ['bash'],
    availableTools: ['bash'],
    injectAgentMd: true,
    markdownVisualRender: false,
    commandTimeoutSeconds: 300,
    skills: [],
  };

  mocked.getAgentSettings.mockImplementation((scope) =>
    Promise.resolve(scope === 'local' ? { ...localState } : { ...cloudState }),
  );

  let holdFirstResolve!: (next: AgentSettings) => void;
  let holdFirst = true;
  mocked.updateAgentSettings.mockImplementation((patch, scope) => {
    const target = scope === 'local' ? localState : cloudState;
    const updated: AgentSettings = { ...target, ...patch };
    if (scope === 'local') localState = updated;
    else cloudState = updated;
    if (holdFirst) {
      holdFirst = false;
      return new Promise<AgentSettings>((resolve) => {
        holdFirstResolve = resolve;
      });
    }
    return Promise.resolve(updated);
  });

  const { unmount } = render(<AgentPage />);
  expect(await screen.findByTestId('agent-timeout-badge')).toHaveTextContent('120 秒');
  expect(screen.getByRole('button', { name: '120 秒' })).toHaveAttribute('aria-pressed', 'true');

  // Rapid clicks while first PATCH is in flight must serialize cleanly without dropping either update.
  await user.click(screen.getByRole('button', { name: '600 秒' }));
  await user.click(screen.getByRole('button', { name: '不限时' }));
  expect(mocked.updateAgentSettings).toHaveBeenCalledTimes(1);
  expect(mocked.updateAgentSettings).toHaveBeenCalledWith({ commandTimeoutSeconds: 600 }, 'local', expect.any(AbortSignal));

  await act(async () => {
    holdFirstResolve({ ...localState, commandTimeoutSeconds: 600 });
  });
  await waitFor(() => {
    expect(mocked.updateAgentSettings).toHaveBeenCalledTimes(2);
  });
  expect(mocked.updateAgentSettings).toHaveBeenLastCalledWith({ commandTimeoutSeconds: 0 }, 'local', expect.any(AbortSignal));
  expect(screen.getByTestId('agent-timeout-badge')).toHaveTextContent('不限时');
  expect(screen.getByRole('button', { name: '不限时' })).toHaveAttribute('aria-pressed', 'true');

  // Invalid custom input shows alert and blocks PATCH; Enter commits valid number.
  const customInput = screen.getByLabelText('自定义命令超时秒数');
  await user.clear(customInput);
  await user.type(customInput, '86401{Enter}');
  expect(screen.getByRole('alert')).toHaveTextContent('0 到 86400');
  expect(mocked.updateAgentSettings).toHaveBeenCalledTimes(2);

  await user.clear(customInput);
  await user.type(customInput, '-5');
  await user.tab();
  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(mocked.updateAgentSettings).toHaveBeenCalledTimes(2);

  await user.clear(customInput);
  await user.type(customInput, '240{Enter}');
  await waitFor(() => {
    expect(mocked.updateAgentSettings).toHaveBeenCalledTimes(3);
  });
  expect(mocked.updateAgentSettings).toHaveBeenLastCalledWith({ commandTimeoutSeconds: 240 }, 'local', expect.any(AbortSignal));
  expect(screen.getByTestId('agent-timeout-badge')).toHaveTextContent('240 秒');

  // Type valid draft 480 WITHOUT Enter/blur, then switch scope to cloud -> local unmount must flush 480!
  await user.clear(customInput);
  await user.type(customInput, '480');
  await user.click(screen.getByRole('radio', { name: '网关' }));

  await waitFor(() => {
    expect(mocked.updateAgentSettings).toHaveBeenCalledWith({ commandTimeoutSeconds: 480 }, 'local', expect.any(AbortSignal));
  });
  expect(await screen.findByTestId('agent-timeout-badge')).toHaveTextContent('300 秒');

  // Navigation unmount while cloud input holds uncommitted 900 flushes cloud draft cleanly.
  const cloudInput = screen.getByLabelText('自定义命令超时秒数');
  await user.clear(cloudInput);
  await user.type(cloudInput, '900');
  unmount();
  await waitFor(() => {
    expect(mocked.updateAgentSettings).toHaveBeenCalledWith({ commandTimeoutSeconds: 900 }, 'cloud', expect.any(AbortSignal));
  });
});
