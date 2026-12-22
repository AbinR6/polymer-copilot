import { useCallback, useEffect, useState } from 'react';
import { KineticsWorkbench } from './components/KineticsWorkbench';
import { LiteratureReference } from './components/LiteratureReference';
import { NanocompositeExplorer } from './components/NanocompositeExplorer';
import { TopBar, type ActiveTab } from './components/TopBar';
import { loadBackendConfig, pingBackendHealth, saveBackendConfig } from './lib/apiClient';
import type { BackendConnectionConfig, EngineMode } from './types/scientific';

function getInitialTab(): ActiveTab {
  const hash = window.location.hash.replace('#', '');
  if (hash === 'nanocomposite' || hash === 'literature' || hash === 'kinetics') {
    return hash;
  }
  return 'kinetics';
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(getInitialTab);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('polymer_copilot_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [backendConfig, setBackendConfig] = useState<BackendConnectionConfig>(loadBackendConfig);
  const [engineMode, setEngineMode] = useState<EngineMode>('checking');
  const [scipyVersion, setScipyVersion] = useState<string | undefined>(undefined);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('polymer_copilot_theme', theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  const checkHealth = useCallback(async (cfg: BackendConnectionConfig) => {
    const res = await pingBackendHealth(cfg, 1500);
    setEngineMode(res.ok ? 'connected' : 'browser');
    setScipyVersion(res.scipyVersion);
  }, []);

  useEffect(() => {
    void checkHealth(backendConfig);
    const id = setInterval(() => {
      void checkHealth(backendConfig);
    }, 30000);
    return () => clearInterval(id);
  }, [backendConfig, checkHealth]);

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    window.location.hash = tab;
  };

  const handleSaveBackendConfig = (cfg: BackendConnectionConfig) => {
    saveBackendConfig(cfg);
    setBackendConfig(cfg);
    setEngineMode('checking');
    void checkHealth(cfg);
  };

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden">
      <TopBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        engineMode={engineMode}
        scipyVersion={scipyVersion}
        backendConfig={backendConfig}
        onSaveBackendConfig={handleSaveBackendConfig}
        onRetryConnection={() => {
          setEngineMode('checking');
          void checkHealth(backendConfig);
        }}
      />

      <main className="flex-1">
        {activeTab === 'kinetics' && (
          <KineticsWorkbench
            theme={theme}
            engineMode={engineMode}
            backendConfig={backendConfig}
          />
        )}
        {activeTab === 'nanocomposite' && (
          <NanocompositeExplorer
            theme={theme}
            engineMode={engineMode}
            backendConfig={backendConfig}
          />
        )}
        {activeTab === 'literature' && <LiteratureReference />}
      </main>

      <footer className="border-t border-slate-200 bg-white/70 px-4 py-2.5 text-center text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#111827]/70 dark:text-slate-400">
        Polymer &amp; Controlled-Release Formulation Co-Pilot · Tailored for Dr. Abi Santhosh Aprem (HLL Lifecare R&amp;D) ·{' '}
        {engineMode === 'connected'
          ? 'Local SciPy / scikit-learn Engine Active'
          : 'Browser Mode (CSV data stays strictly on your device)'}
      </footer>
    </div>
  );
}

export default App;
