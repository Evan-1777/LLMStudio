import type { ReactNode } from 'react';
import { Theme } from '@radix-ui/themes';
import { BrowserRouter } from 'react-router-dom';
import radixThemeConfig from '../styles/radix-theme.json';
import { AppProvider, useApp } from './AppProvider';
import { ConnectionGate } from './ConnectionGate';
import { AppRoutes } from './routes';

function ThemedShell({ children }: { children: ReactNode }) {
  const { resolvedTheme } = useApp();
  const preset = radixThemeConfig.mono[resolvedTheme];

  return (
    <Theme
      appearance={preset.appearance as 'light' | 'dark'}
      grayColor={preset.grayColor as 'slate'}
      accentColor={preset.accentColor as 'gray'}
      radius={preset.radius as 'medium'}
      scaling={preset.scaling as '100%'}
      panelBackground={preset.panelBackground as 'solid'}
      hasBackground={false}
      className="app-theme-root"
    >
      {children}
    </Theme>
  );
}

export function App({
  fetchImpl,
  skipInitialBootstrap = false,
}: {
  fetchImpl?: typeof fetch;
  skipInitialBootstrap?: boolean;
}) {
  return (
    <AppProvider
      fetchImpl={fetchImpl}
      skipInitialBootstrap={skipInitialBootstrap}
    >
      <ThemedShell>
        <BrowserRouter useTransitions={false}>
          <div className="app-frame">
            <div
              className="desktop-titlebar"
              data-testid="desktop-titlebar"
              aria-hidden="true"
            >
              <span className="desktop-titlebar__brand">LLMStudio</span>
            </div>
            <div className="app-frame__body">
              <ConnectionGate>
                <AppRoutes />
              </ConnectionGate>
            </div>
          </div>
        </BrowserRouter>
      </ThemedShell>
    </AppProvider>
  );
}
