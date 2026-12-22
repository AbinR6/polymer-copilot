import { useState, useRef, useEffect } from 'react';
import {
  Activity,
  BookOpen,
  FlaskConical,
  Layers,
  Moon,
  RefreshCw,
  Server,
  Sun,
  X,
} from 'lucide-react';
import type { BackendConnectionConfig, EngineMode } from '../types/scientific';

export type ActiveTab = 'kinetics' | 'nanocomposite' | 'literature';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  engineMode: EngineMode;
  scipyVersion?: string;
  backendConfig: BackendConnectionConfig;
  onSaveBackendConfig: (cfg: BackendConnectionConfig) => void;
  onRetryConnection: () => void;
}

export function TopBar({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  engineMode,
  scipyVersion,
  backendConfig,
  onSaveBackendConfig,
  onRetryConnection,
}: TopBarProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [draftUrl, setDraftUrl] = useState(backendConfig.url);
  const [draftKey, setDraftKey] = useState(backendConfig.apiKey);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftUrl(backendConfig.url);
    setDraftKey(backendConfig.apiKey);
  }, [backendConfig]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    }
    if (popoverOpen) document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [popoverOpen]);

  const tabs: Array<{ id: ActiveTab; label: string; shortLabel: string; icon: typeof Activity }> = [
    { id: 'kinetics', label: 'Release Kinetics', shortLabel: 'Kinetics', icon: Activity },
    { id: 'nanocomposite', label: 'NR Nanocomposites', shortLabel: 'Composites', icon: Layers },
    { id: 'literature', label: 'Literature & Chemicals', shortLabel: 'References', icon: BookOpen },
  ];

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveBackendConfig({
      url: draftUrl.trim() || 'http://127.0.0.1:8000',
      apiKey: draftKey.trim(),
    });
    setPopoverOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#111827]/95">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-600/10 text-teal-700 ring-1 ring-teal-600/20 dark:bg-teal-400/10 dark:text-teal-300 dark:ring-teal-400/25">
            <FlaskConical className="h-4 w-4" strokeWidth={1.6} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100 sm:text-base">
                Polymer Co-Pilot
              </span>
              <span className="hidden rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300 md:inline-block">
                HLL R&amp;D
              </span>
            </div>
            <p className="hidden truncate text-[11px] text-slate-500 dark:text-slate-400 sm:block">
              Controlled-Release &amp; Nanocomposite Informatics
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav aria-label="Primary workbench views" className="hidden items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80 lg:flex">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTab(t.id)}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-teal-700 shadow-xs dark:bg-slate-900 dark:text-teal-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2 relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setPopoverOpen((prev) => !prev)}
            title="Configure local FastAPI engine or Cloudflare Tunnel URL"
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
              engineMode === 'connected'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                engineMode === 'connected'
                  ? 'bg-emerald-500'
                  : engineMode === 'checking'
                    ? 'bg-amber-500 animate-pulse'
                    : 'bg-slate-400'
              }`}
            />
            <span className="hidden sm:inline">
              {engineMode === 'connected'
                ? `Local Engine Connected${scipyVersion ? ` (SciPy ${scipyVersion})` : ''}`
                : engineMode === 'checking'
                  ? 'Checking Engine...'
                  : 'Browser Mode'}
            </span>
            <span className="sm:hidden">
              {engineMode === 'connected' ? 'Engine' : 'Browser'}
            </span>
          </button>

          {popoverOpen && (
            <div className="absolute right-0 top-11 z-50 w-80 rounded-xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Server className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                  <span>Compute Engine Connection</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPopoverOpen(false)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Close settings"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mb-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                When offline, all curve fitting and surrogate predictions run locally in your browser.
                Connect a local FastAPI engine or Cloudflare Tunnel URL for SciPy &amp; scikit-learn precision.
              </p>
              <form onSubmit={handleSave} className="space-y-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Backend Base URL
                  </label>
                  <input
                    type="url"
                    value={draftUrl}
                    onChange={(e) => setDraftUrl(e.target.value)}
                    placeholder="http://127.0.0.1:8000"
                    className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Optional X-API-Key (localStorage only)
                  </label>
                  <input
                    type="password"
                    value={draftKey}
                    onChange={(e) => setDraftKey(e.target.value)}
                    placeholder="Required only if tunnel enforces auth"
                    className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={onRetryConnection}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Ping
                  </button>
                  <button
                    type="submit"
                    className="rounded-md bg-teal-600 px-3 py-1 text-xs font-medium text-white hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400 cursor-pointer"
                  >
                    Save &amp; Connect
                  </button>
                </div>
              </form>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" strokeWidth={1.6} /> : <Sun className="h-4 w-4" strokeWidth={1.6} />}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet sub-nav */}
      <div className="flex border-t border-slate-100 bg-slate-50/80 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900/80 lg:hidden">
        <div className="flex w-full gap-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTab(t.id)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-teal-700 shadow-xs dark:bg-slate-800 dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span className="truncate">{t.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
