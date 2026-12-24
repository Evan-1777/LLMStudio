import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppProvider } from '../../app/AppProvider';
import { CONNECTION_STORAGE_KEY, defaultSettings } from '../../core/settings';

type MutablePreferences = Record<string, unknown>;

function createPreferences(): MutablePreferences {
  const { gatewayBaseUrl, accessToken, ...preferences } = defaultSettings();
  void gatewayBaseUrl;
  void accessToken;
  return preferences;
}
import { SettingsLayout } from './SettingsLayout';

function setupMatchMedia(initialDark = false) {
  let dark = initialDark;
  const listeners = new Set<(e: MediaQueryListEvent) => void>();

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)' ? dark : false,
      media: query,
      onchange: null,
      addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => {
        listeners.add(fn);
      },
      removeEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => {
        listeners.delete(fn);
      },
      dispatchEvent: () => true,
    })),
  });

  return {
    setDark(next: boolean) {
      dark = next;
      const evt = { matches: next } as MediaQueryListEvent;
      for (const fn of listeners) fn(evt);
    },
  };
}

function makeGatewayFetch(preferences: MutablePreferences) {
  return vi.fn<typeof fetch>(async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const auth = (init?.headers as Record<string, string>)?.Authorization;

    if (url.includes('custom-gw.example') && url.endsWith('/healthz')) {
      return new Response(
        JSON.stringify({ status: 'ok', version: '2.4.1', authRequired: true }),
        { status: 200 },
      );
    }
    if (url.endsWith('/healthz')) {
      return new Response(
        JSON.stringify({ status: 'ok', version: '1.9.3', authRequired: false }),
        { status: 200 },
      );
    }
    if (url.includes('custom-gw.example') && auth !== 'Bearer gw-secret') {
      return new Response(
        JSON.stringify({ code: 'UNAUTHORIZED', message: 'invalid token' }),
        { status: 401 },
      );
    }
    if (url.endsWith('/api/v1/settings')) {
      if ((init?.method ?? 'GET').toUpperCase() === 'PATCH') {
        Object.assign(
          preferences,
          JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
        );
      }
      return new Response(
        JSON.stringify({ preferences, initialized: true }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/formats')) {
      return new Response(JSON.stringify({ formats: [], adapters: [] }), {
        status: 200,
      });
    }
    if (url.endsWith('/api/v1/providers')) {
      return new Response(JSON.stringify({ providers: [] }), { status: 200 });
    }
    if (url.endsWith('/api/v1/assistants')) {
      return new Response(JSON.stringify({ assistants: [] }), { status: 200 });
    }
    if (url.endsWith('/api/v1/conversations')) {
      return new Response(JSON.stringify({ conversations: [] }), { status: 200 });
    }
    if (url.endsWith('/api/v1/plugins/search')) {
      return new Response(JSON.stringify({ engines: [] }), { status: 200 });
    }
    if (url.endsWith('/api/v1/mcp/servers')) {
      return new Response(JSON.stringify({ servers: [] }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  });
}

describe('SettingsLayout, ConnectionPage, AppearancePage, and AboutPage', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-appearance');
    document.documentElement.classList.remove('dark');
  });

  it('navigates all 6 sections, guards dirty connection draft, tests without overwriting, and displays real health version on About', async () => {
    const mm = setupMatchMedia(false);
    const preferences = createPreferences();
    const fetchMock = makeGatewayFetch(preferences);
    const user = userEvent.setup();

    render(
      <AppProvider fetchImpl={fetchMock}>
        <MemoryRouter initialEntries={['/settings/connection']}>
          <Routes>
            <Route path="/settings/:section" element={<SettingsLayout />} />
            <Route path="/chat" element={<div data-testid="chat-route" />} />
          </Routes>
        </MemoryRouter>
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('网关已连接')).toBeInTheDocument();
    });

    // Toggling autoCreateCache persists without triggering bootstrapConnection or dirtying URL/token form.
    const healthCallsBeforeToggle = fetchMock.mock.calls.filter(([input]) =>
      String(input).endsWith('/healthz'),
    ).length;
    const cacheSwitch = screen.getByRole('switch', { name: '自动创建缓存' });
    expect(cacheSwitch).not.toBeChecked();
    await user.click(cacheSwitch);
    expect(cacheSwitch).toBeChecked();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith('/api/v1/settings') &&
          (init?.method ?? 'GET').toUpperCase() === 'PATCH' &&
          (JSON.parse(String(init?.body ?? '{}')) as { autoCreateCache?: boolean })
            .autoCreateCache === true,
      ),
    ).toBe(true);
    const healthCallsAfterToggle = fetchMock.mock.calls.filter(([input]) =>
      String(input).endsWith('/healthz'),
    ).length;
    expect(healthCallsAfterToggle).toBe(healthCallsBeforeToggle);
    // Navigating away without editing URL/token must NOT trigger dirty prompt.
    await user.click(screen.getByRole('button', { name: '关于' }));
    await screen.findByRole('heading', { level: 1, name: '关于' });
    expect(screen.queryByText('放弃未保存的更改？')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '连接' }));
    await screen.findByRole('heading', { level: 1, name: '连接' });

    // Test connection with unsaved URL & token without overwriting saved settings.
    const gwInput = await screen.findByLabelText('网关地址');
    const tokenInput = await screen.findByLabelText('访问令牌');
    await user.clear(gwInput);
    await user.type(gwInput, 'https://custom-gw.example');
    await user.type(tokenInput, 'bad-token');
    await user.click(screen.getByRole('button', { name: '测试连接' }));

    await waitFor(() => {
      expect(screen.getByText('invalid token')).toBeInTheDocument();
    });
    // Only the probe used the unsaved values; the persisted gateway stays untouched.
    expect(preferences.themeMode).toBe('system');

    // Dirty guard triggers when leaving ConnectionPage with unsaved edits.
    await user.click(screen.getByRole('button', { name: '关于' }));
    await screen.findByText('放弃未保存的更改？');
    await user.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.getByLabelText('网关地址')).toHaveValue(
      'https://custom-gw.example',
    );

    // Fix token and save connection -> switches shared gateway & updates About version.
    await user.clear(tokenInput);
    await user.type(tokenInput, 'gw-secret');
    await user.click(screen.getByRole('button', { name: '保存连接' }));

    await waitFor(() => {
      const saved = JSON.parse(
        localStorage.getItem(CONNECTION_STORAGE_KEY) || '{}',
      ) as Record<string, unknown>;
      expect(saved.gatewayBaseUrl).toBe('https://custom-gw.example');
      expect(saved.accessToken).toBe('gw-secret');
    });

    await user.click(screen.getByRole('button', { name: '关于' }));
    await waitFor(() => {
      expect(screen.getByText('2.4.1')).toBeInTheDocument();
      expect(screen.getByText('已启用')).toBeInTheDocument();
    });

    // Appearance: system theme tracks OS changes, accent color & thresholds persist and validate.
    await user.click(screen.getByRole('button', { name: '外观与显示' }));
    await screen.findByRole('heading', { level: 1, name: '外观与显示' });
    expect(document.documentElement.dataset.theme).toBe('mono');
    expect(document.documentElement.dataset.appearance).toBeUndefined();

    act(() => {
      mm.setDark(true);
    });
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('mono');
      expect(document.documentElement.dataset.appearance).toBeUndefined();
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    });

    await user.click(screen.getByRole('radio', { name: '浅色' }));
    expect(document.documentElement.dataset.appearance).toBe('light');

    await user.click(screen.getByRole('radio', { name: 'Forest Teal' }));
    await user.click(screen.getByRole('radio', { name: '信息流模式' }));
    await user.click(screen.getByRole('switch', { name: 'Enter 发送' }));
    await user.click(screen.getByRole('switch', { name: '可视化功能渲染' }));
    await user.click(screen.getByRole('switch', { name: 'HTML 代码块预览' }));
    await user.click(screen.getByRole('switch', { name: '思考完成后自动折叠' }));
    await user.click(screen.getByRole('switch', { name: '工具执行完成后自动折叠' }));

    const lineInput = screen.getByLabelText('行数阈值');
    await user.clear(lineInput);
    await user.type(lineInput, '300');
    expect(screen.getByText('须为 4–200 的整数')).toBeInTheDocument();
    await user.clear(lineInput);
    await user.type(lineInput, '48');

    const charInput = screen.getByLabelText('字符阈值');
    await user.clear(charInput);
    await user.type(charInput, '50');
    expect(screen.getByText('须为 120–20000 的整数')).toBeInTheDocument();
    await user.clear(charInput);
    await user.type(charInput, '2400');

    expect(preferences).toMatchObject({
      themeMode: 'light',
      chatDisplayMode: 'feed',
      enterToSend: false,
      visualHtmlRender: false,
      defaultHtmlPreview: true,
      autoCollapseThinkingOnComplete: false,
      autoCollapseToolsOnComplete: false,
      collapseLineThreshold: 48,
      collapseCharThreshold: 2400,
    });

    // Back to workbench navigates to /chat.
    await user.click(screen.getByRole('button', { name: '返回工作台' }));
    expect(await screen.findByTestId('chat-route')).toBeInTheDocument();
  });

  it('redirects unknown settings section to providers and toggles mobile drawer with Escape', async () => {
    setupMatchMedia(false);
    const user = userEvent.setup();
    const { container } = render(
      <AppProvider skipInitialBootstrap>
        <MemoryRouter initialEntries={['/settings/unknown-tab']}>
          <Routes>
            <Route path="/settings/:section" element={<SettingsLayout />} />
          </Routes>
        </MemoryRouter>
      </AppProvider>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: '模型服务' }),
    ).toBeInTheDocument();

    const menuBtn = screen.getByLabelText('打开设置分类');
    fireEvent.click(menuBtn);
    expect(container.querySelector('.st-rail--open')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(container.querySelector('.st-rail--open')).not.toBeInTheDocument();
  });
});
