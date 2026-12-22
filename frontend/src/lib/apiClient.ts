import type {
  BackendConnectionConfig,
  FormulationInput,
  GeometryType,
  KineticsFitResponse,
  NanocompositePredictResponse,
} from '../types/scientific';
import { fitKineticsBrowser } from './kineticsFallback';
import type { BrowserNanocompositeSurrogate } from './nanocompositeFallback';

const STORAGE_KEY = 'polymer_copilot_backend_config_v1';

export function loadBackendConfig(): BackendConnectionConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BackendConnectionConfig>;
      return {
        url: (parsed.url || 'http://127.0.0.1:8000').replace(/\/+$/, ''),
        apiKey: parsed.apiKey || '',
      };
    }
  } catch {
    // Ignore storage access errors
  }
  return { url: 'http://127.0.0.1:8000', apiKey: '' };
}

export function saveBackendConfig(cfg: BackendConnectionConfig): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ url: cfg.url.replace(/\/+$/, ''), apiKey: cfg.apiKey })
    );
  } catch {
    // Ignore storage access errors
  }
}

export async function pingBackendHealth(
  cfg: BackendConnectionConfig,
  timeoutMs = 1500
): Promise<{ ok: boolean; scipyVersion?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${cfg.url}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!resp.ok) return { ok: false };
    const data = (await resp.json()) as { status?: string; scipy_version?: string };
    return { ok: data.status === 'ok', scipyVersion: data.scipy_version };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function fitKineticsHybrid(
  times: number[],
  releasePct: number[],
  geometry: GeometryType,
  cfg: BackendConnectionConfig,
  preferBackend: boolean
): Promise<{ data: KineticsFitResponse; engine: 'backend' | 'browser' }> {
  if (preferBackend) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (cfg.apiKey.trim()) headers['X-API-Key'] = cfg.apiKey.trim();
      const resp = await fetch(`${cfg.url}/api/kinetics/fit`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ time_days: times, release_pct: releasePct, geometry, m_inf: 100 }),
        signal: controller.signal,
      });
      if (resp.ok) {
        const data = (await resp.json()) as KineticsFitResponse;
        return { data, engine: 'backend' };
      }
    } catch {
      // Fall back cleanly to browser engine
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    data: fitKineticsBrowser(times, releasePct, geometry, 100),
    engine: 'browser',
  };
}

export async function predictNanocompositeHybrid(
  input: FormulationInput,
  cfg: BackendConnectionConfig,
  preferBackend: boolean,
  browserSurrogate: BrowserNanocompositeSurrogate | null
): Promise<{ data: NanocompositePredictResponse; engine: 'backend' | 'browser' } | null> {
  if (preferBackend) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (cfg.apiKey.trim()) headers['X-API-Key'] = cfg.apiKey.trim();
      const resp = await fetch(`${cfg.url}/api/nanocomposite/predict`, {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
        signal: controller.signal,
      });
      if (resp.ok) {
        const data = (await resp.json()) as NanocompositePredictResponse;
        return { data, engine: 'backend' };
      }
    } catch {
      // Fall back cleanly to browser surrogate
    } finally {
      clearTimeout(timer);
    }
  }

  if (!browserSurrogate) return null;
  return {
    data: browserSurrogate.predict(input),
    engine: 'browser',
  };
}
