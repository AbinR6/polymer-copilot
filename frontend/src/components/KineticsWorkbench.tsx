import { useEffect, useMemo, useRef, useState } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { EChartPanel, type EChartPanelHandle } from './EChartPanel';
import { fitKineticsHybrid } from '../lib/apiClient';
import { detectTimeColumn, parseScientificCsv } from '../lib/csvParser';
import type {
  BackendConnectionConfig,
  EngineMode,
  GeometryType,
  KineticModelResult,
  KineticsFitResponse,
  ModelId,
} from '../types/scientific';

interface KineticsWorkbenchProps {
  theme: 'light' | 'dark';
  engineMode: EngineMode;
  backendConfig: BackendConnectionConfig;
}

interface DatasetState {
  label: string;
  isDemo: boolean;
  notice: string;
  timeCol: string;
  seriesCols: string[];
  activeSeries: string;
  comparatorSeries: string | null;
  rows: Array<Record<string, number>>;
}

const MODEL_STYLES: Record<ModelId, { colorLight: string; colorDark: string; dash: 'solid' | 'dashed' | 'dotted' }> = {
  korsmeyer_peppas: { colorLight: '#0D9488', colorDark: '#2DD4BF', dash: 'solid' },
  first_order: { colorLight: '#2563EB', colorDark: '#60A5FA', dash: 'dashed' },
  higuchi: { colorLight: '#7C3AED', colorDark: '#A78BFA', dash: 'dotted' },
  zero_order: { colorLight: '#64748B', colorDark: '#94A3B8', dash: 'dashed' },
};

const SERIES_LABELS: Record<string, string> = {
  plga_coated_pct: 'PLGA 75/25 Coated CuT380',
  uncoated_pct: 'Uncoated CuT380 (Control)',
  cumulative_release_pct: 'Cumulative Release (%)',
};

function formatSeriesLabel(col: string): string {
  return SERIES_LABELS[col] ?? col.replace(/_/g, ' ');
}

function formatShortSeriesLabel(col: string): string {
  if (col === 'plga_coated_pct') return 'PLGA 75/25';
  if (col === 'uncoated_pct') return 'Uncoated CuT380';
  return formatSeriesLabel(col);
}

function formatParamLines(model: KineticModelResult): string[] {
  if (!model.params) return ['—'];
  const unitMap: Record<string, string> = {
    k0: ' %/day',
    Qinf: '%',
    k1: ' day⁻¹',
    kH: ' %/day⁰·⁵',
    k: ' day⁻ⁿ',
    n: '',
  };
  return Object.entries(model.params).map(
    ([k, v]) => `${k}=${v.toFixed(4)}${unitMap[k] ?? ''}`
  );
}

export function KineticsWorkbench({ theme, engineMode, backendConfig }: KineticsWorkbenchProps) {
  const [dataset, setDataset] = useState<DatasetState | null>(null);
  const [geometry, setGeometry] = useState<GeometryType>('slab');
  const [visibleModels, setVisibleModels] = useState<Record<ModelId, boolean>>({
    zero_order: false,
    first_order: true,
    higuchi: true,
    korsmeyer_peppas: true,
  });
  const [fitResult, setFitResult] = useState<KineticsFitResponse | null>(null);
  const [selectedResidualModel, setSelectedResidualModel] = useState<ModelId | null>(null);
  const [lastEngineUsed, setLastEngineUsed] = useState<'backend' | 'browser'>('browser');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [controlsOpenMobile, setControlsOpenMobile] = useState(false);

  const heroChartRef = useRef<EChartPanelHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadDemoDataset = async () => {
    setErrorMsg(null);
    try {
      const resp = await fetch(`${import.meta.env.BASE_URL}samples/cu_iud_plga_release_demo.csv`);
      if (!resp.ok) throw new Error('Failed to load demo CSV.');
      const text = await resp.text();
      const parsed = parseScientificCsv(text);
      const timeCol = detectTimeColumn(parsed.headers);
      const seriesCols = parsed.headers.filter((h) => h !== timeCol);
      setDataset({
        label: 'CuT380 IUD Demo (Uncoated vs PLGA 75/25)',
        isDemo: true,
        notice:
          parsed.comments[0] ||
          'Illustrative Demo Curve (synthesized from published qualitative behavior, not raw lab measurements)',
        timeCol,
        seriesCols,
        activeSeries: seriesCols.includes('plga_coated_pct') ? 'plga_coated_pct' : seriesCols[0],
        comparatorSeries: seriesCols.includes('uncoated_pct') ? 'uncoated_pct' : null,
        rows: parsed.rows,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load demo dataset.');
    }
  };

  useEffect(() => {
    void loadDemoDataset();
  }, []);

  // Re-fit whenever dataset, active series, geometry, or backend connection changes
  useEffect(() => {
    if (!dataset) return;
    let cancelled = false;

    const times = dataset.rows.map((r) => r[dataset.timeCol]);
    const releases = dataset.rows.map((r) => r[dataset.activeSeries]);

    void (async () => {
      try {
        const { data, engine } = await fitKineticsHybrid(
          times,
          releases,
          geometry,
          backendConfig,
          engineMode === 'connected'
        );
        if (!cancelled) {
          setFitResult(data);
          setLastEngineUsed(engine);
          setSelectedResidualModel(data.best_model_id);
          setErrorMsg(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to fit kinetic models.');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [dataset, geometry, engineMode, backendConfig]);

  const handleCsvFile = async (file: File) => {
    setErrorMsg(null);
    try {
      const text = await file.text();
      const parsed = parseScientificCsv(text);
      const timeCol = detectTimeColumn(parsed.headers);
      const seriesCols = parsed.headers.filter((h) => h !== timeCol);
      if (seriesCols.length === 0) throw new Error('No release percentage column found.');
      setDataset({
        label: file.name,
        isDemo: false,
        notice: `Uploaded local file (${parsed.rows.length} time points) — processed locally`,
        timeCol,
        seriesCols,
        activeSeries: seriesCols[0],
        comparatorSeries: seriesCols.length > 1 ? seriesCols[1] : null,
        rows: parsed.rows,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid CSV file.');
    }
  };

  const isDark = theme === 'dark';

  const buildHeroOption = (includeExportHeader = false): EChartsCoreOption => {
    if (!dataset || !fitResult) return {};

    const textColor = isDark ? '#E2E8F0' : '#0F172A';
    const mutedColor = isDark ? '#94A3B8' : '#475569';
    const gridColor = isDark ? '#1E293B' : '#E2E8F0';
    const surfaceBg = isDark ? '#111827' : '#FFFFFF';

    const activeObs = fitResult.observed.map((p) => [p.time_days, p.release_pct]);
    const validKpPoints = fitResult.observed
      .filter((p) => p.release_pct <= 60)
      .map((p) => [p.time_days, p.release_pct]);
    const excludedKpPoints = fitResult.observed
      .filter((p) => p.release_pct > 60)
      .map((p) => [p.time_days, p.release_pct]);

    const series: Array<Record<string, unknown>> = [];

    // Comparator series (e.g., Uncoated CuT380 in copper amber)
    if (dataset.comparatorSeries && dataset.comparatorSeries !== dataset.activeSeries) {
      const compData = dataset.rows.map((r) => [r[dataset.timeCol], r[dataset.comparatorSeries!]]);
      series.push({
        name: formatSeriesLabel(dataset.comparatorSeries),
        type: 'line',
        data: compData,
        smooth: 0.25,
        symbol: 'diamond',
        symbolSize: 6,
        lineStyle: { color: '#D97706', width: 2, type: 'dashed' },
        itemStyle: { color: '#D97706' },
        z: 2,
      });
    }

    const burstEnd = Math.max(fitResult.burst_diagnostics.early_window_days, 1);
    const maxT = activeObs.length ? Math.max(...activeObs.map((p) => p[0])) : 90;

    // Active Observed points (inside <= 60% KP window) with regime markArea/markLine
    series.push({
      name: `${formatShortSeriesLabel(dataset.activeSeries)} (≤60%)`,
      type: 'scatter',
      data: validKpPoints,
      symbolSize: 8,
      itemStyle: {
        color: isDark ? '#2DD4BF' : '#0D9488',
        borderColor: surfaceBg,
        borderWidth: 1.5,
      },
      z: 5,
      markArea: {
        silent: true,
        data: [
          [
            {
              name: 'Burst',
              xAxis: 0,
              yAxis: 0,
              itemStyle: {
                color: isDark ? 'rgba(245, 158, 11, 0.10)' : 'rgba(217, 119, 6, 0.08)',
              },
              label: {
                show: true,
                position: 'insideTopLeft',
                distance: 6,
                color: isDark ? '#FBBF24' : '#B45309',
                fontSize: 10,
                fontFamily: 'JetBrains Mono, monospace',
              },
            },
            { xAxis: burstEnd, yAxis: 100 },
          ],
          [
            {
              name: 'Mt/M∞ ≤ 0.60 Valid KP Fit Window',
              xAxis: 0,
              yAxis: 0,
              itemStyle: {
                color: isDark ? 'rgba(45, 212, 191, 0.05)' : 'rgba(13, 148, 136, 0.05)',
              },
              label: {
                show: true,
                position: 'insideBottomRight',
                distance: 6,
                color: isDark ? '#5EEAD4' : '#0F766E',
                fontSize: 10,
                fontFamily: 'JetBrains Mono, monospace',
              },
            },
            { xAxis: maxT, yAxis: 60 },
          ],
        ],
      },
      markLine: {
        silent: true,
        symbol: 'none',
        lineStyle: {
          color: isDark ? '#2DD4BF' : '#0D9488',
          type: 'dashed',
          width: 1.2,
          opacity: 0.7,
        },
        label: {
          show: true,
          position: 'insideEndTop',
          formatter: 'Mt/M∞ = 0.60',
          color: isDark ? '#5EEAD4' : '#0F766E',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
        data: [{ yAxis: 60 }],
      },
    });

    if (excludedKpPoints.length > 0) {
      series.push({
        name: `${formatShortSeriesLabel(dataset.activeSeries)} (>60% excl.)`,
        type: 'scatter',
        data: excludedKpPoints,
        symbol: 'circle',
        symbolSize: 7,
        itemStyle: {
          color: 'transparent',
          borderColor: isDark ? '#94A3B8' : '#64748B',
          borderWidth: 1.8,
        },
        z: 4,
      });
    }

    // Fitted curves
    for (const model of fitResult.models) {
      if (model.status !== 'ok' || !model.curve || !visibleModels[model.id]) continue;
      const st = MODEL_STYLES[model.id];
      const color = isDark ? st.colorDark : st.colorLight;
      series.push({
        name: `${model.name} (R²=${model.r2?.toFixed(4)})`,
        type: 'line',
        data: model.curve.map((pt) => [pt.t, pt.y]),
        showSymbol: false,
        smooth: false,
        lineStyle: {
          color,
          width: model.id === fitResult.best_model_id ? 2.6 : 1.9,
          type: st.dash,
        },
        itemStyle: { color },
        z: model.id === fitResult.best_model_id ? 4 : 3,
      });
    }

    const bestModel = fitResult.models.find((m) => m.id === fitResult.best_model_id);
    const kpModel = fitResult.models.find((m) => m.id === 'korsmeyer_peppas');
    const summaryText = bestModel
      ? `Active: ${formatSeriesLabel(dataset.activeSeries)} | Best: ${bestModel.name} (R²=${bestModel.r2?.toFixed(4)}, RMSE=${bestModel.rmse?.toFixed(2)}%)` +
        (kpModel?.params?.n ? ` | KP n=${kpModel.params.n.toFixed(3)} (${kpModel.mechanism})` : '')
      : '';

    return {
      animationDuration: 220,
      animationDurationUpdate: 200,
      title: includeExportHeader
        ? {
            text: 'Controlled-Release Dissolution Kinetics',
            subtext: summaryText,
            left: 16,
            top: 8,
            textStyle: { color: textColor, fontSize: 15, fontWeight: 600 },
            subtextStyle: { color: mutedColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
          }
        : undefined,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'cross', label: { backgroundColor: isDark ? '#1E293B' : '#334155' } },
        backgroundColor: surfaceBg,
        borderColor: gridColor,
        textStyle: { color: textColor, fontSize: 12, fontFamily: 'JetBrains Mono, monospace' },
      },
      legend: {
        top: includeExportHeader ? 54 : 4,
        left: 12,
        right: 12,
        type: 'plain',
        itemGap: 10,
        textStyle: { color: mutedColor, fontSize: 11 },
      },
      grid: {
        top: includeExportHeader ? 108 : 66,
        left: 60,
        right: 20,
        bottom: 50,
      },
      xAxis: {
        type: 'value',
        name: 'Time (days)',
        nameLocation: 'middle',
        nameGap: 28,
        nameTextStyle: { color: mutedColor, fontSize: 12, fontWeight: 500 },
        axisLabel: { color: mutedColor, fontFamily: 'JetBrains Mono, monospace', fontSize: 11 },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      yAxis: {
        type: 'value',
        name: 'Cumulative Release (%)',
        nameLocation: 'middle',
        nameGap: 42,
        min: 0,
        max: 105,
        interval: 20,
        nameTextStyle: { color: mutedColor, fontSize: 12, fontWeight: 500 },
        axisLabel: {
          color: mutedColor,
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: 11,
          formatter: (val: number) => (val <= 100 ? String(val) : ''),
        },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      dataZoom: includeExportHeader
        ? undefined
        : [
            {
              type: 'inside',
              xAxisIndex: 0,
            },
          ],
      series,
    };
  };

  const heroOption = useMemo(() => buildHeroOption(false), [dataset, fitResult, visibleModels, isDark]);

  const activeResidualModel = useMemo(() => {
    if (!fitResult) return null;
    return (
      fitResult.models.find((m) => m.id === selectedResidualModel && m.status === 'ok') ??
      fitResult.models.find((m) => m.id === fitResult.best_model_id) ??
      null
    );
  }, [fitResult, selectedResidualModel]);

  const residualsOption = useMemo<EChartsCoreOption>(() => {
    if (!fitResult || !activeResidualModel || !activeResidualModel.residuals) return {};
    const mutedColor = isDark ? '#94A3B8' : '#475569';
    const gridColor = isDark ? '#1E293B' : '#E2E8F0';
    const textColor = isDark ? '#E2E8F0' : '#0F172A';
    const surfaceBg = isDark ? '#111827' : '#FFFFFF';

    const pts = fitResult.observed
      .map((obs, idx) => {
        const res = activeResidualModel.residuals?.[idx];
        return res == null ? null : [obs.time_days, res];
      })
      .filter((x): x is [number, number] => x !== null);

    return {
      animationDuration: 180,
      tooltip: {
        trigger: 'axis',
        backgroundColor: surfaceBg,
        borderColor: gridColor,
        textStyle: { color: textColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
      },
      grid: { top: 20, left: 48, right: 16, bottom: 28 },
      xAxis: {
        type: 'value',
        axisLabel: { color: mutedColor, fontFamily: 'JetBrains Mono, monospace', fontSize: 10 },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      yAxis: {
        type: 'value',
        name: 'Residual (%)',
        nameTextStyle: { color: mutedColor, fontSize: 10 },
        axisLabel: { color: mutedColor, fontFamily: 'JetBrains Mono, monospace', fontSize: 10 },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      series: [
        {
          name: `${activeResidualModel.name} Residual`,
          type: 'bar',
          barWidth: 7,
          data: pts,
          itemStyle: {
            color: (params: { data: [number, number] }) =>
              params.data[1] >= 0 ? (isDark ? '#2DD4BF' : '#0D9488') : '#D97706',
          },
          markLine: {
            silent: true,
            symbol: 'none',
            label: { show: false },
            lineStyle: { color: mutedColor, width: 1 },
            data: [{ yAxis: 0 }],
          },
        },
      ],
    };
  }, [fitResult, activeResidualModel, isDark]);

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-4 sm:px-6">
      {/* Mobile controls toggle */}
      <div className="mb-3 flex items-center justify-between lg:hidden">
        <button
          type="button"
          onClick={() => setControlsOpenMobile((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>{controlsOpenMobile ? 'Hide Controls' : 'Dataset & Model Controls'}</span>
        </button>
        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
          {lastEngineUsed === 'backend' ? 'SciPy Fit' : 'Browser Fit'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Slim Control Rail */}
        <aside
          className={`${
            controlsOpenMobile ? 'block' : 'hidden'
          } min-w-0 space-y-4 lg:col-span-3 lg:block`}
        >
          {/* Dataset Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                1. Dissolution Dataset
              </h2>
              {dataset && !dataset.isDemo && (
                <button
                  type="button"
                  onClick={() => void loadDemoDataset()}
                  className="text-[11px] font-medium text-teal-600 hover:underline dark:text-teal-400 cursor-pointer"
                >
                  Reset Demo
                </button>
              )}
            </div>

            {/* Drag & Drop Uploader */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void handleCsvFile(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-3 py-4 text-center transition-colors ${
                isDragging
                  ? 'border-teal-500 bg-teal-50/60 dark:bg-teal-950/30'
                  : 'border-slate-300 bg-slate-50/60 hover:border-teal-500/60 dark:border-slate-700 dark:bg-slate-900/60'
              }`}
            >
              <Upload className="mb-1.5 h-4 w-4 text-teal-600 dark:text-teal-400" strokeWidth={1.6} />
              <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Drop HPLC / AAS release CSV
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                or click to browse local file
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleCsvFile(f);
                }}
              />
            </div>

            <div className="mt-2.5 flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1 truncate text-slate-600 dark:text-slate-400">
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                <span className="truncate">{dataset?.label ?? 'Loading...'}</span>
              </span>
              <a
                href={`${import.meta.env.BASE_URL}samples/kinetics_upload_template.csv`}
                download="kinetics_upload_template.csv"
                className="shrink-0 font-medium text-teal-600 hover:underline dark:text-teal-400"
              >
                Template CSV
              </a>
            </div>

            {/* Active series selector if CSV has multiple release columns */}
            {dataset && dataset.seriesCols.length > 1 && (
              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <label
                  htmlFor="active-series-select"
                  className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                >
                  Active Fitted Curve
                </label>
                <select
                  id="active-series-select"
                  value={dataset.activeSeries}
                  onChange={(e) => {
                    const next = e.target.value;
                    const comp = dataset.seriesCols.find((c) => c !== next) ?? null;
                    setDataset({ ...dataset, activeSeries: next, comparatorSeries: comp });
                  }}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {dataset.seriesCols.map((col) => (
                    <option key={col} value={col}>
                      {formatSeriesLabel(col)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {dataset?.notice && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 p-2.5 text-[11px] leading-snug text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{dataset.notice}</span>
              </div>
            )}
          </div>

          {/* Geometry & Mechanism Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
            <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              2. Device Geometry (Ritger–Peppas)
            </h2>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'slab', label: 'Thin Film', threshold: 'n ≤ 0.50' },
                  { id: 'cylinder', label: 'Cylinder', threshold: 'n ≤ 0.45' },
                  { id: 'sphere', label: 'Sphere', threshold: 'n ≤ 0.43' },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGeometry(g.id)}
                  className={`rounded-lg border px-2 py-2 text-center transition-colors cursor-pointer ${
                    geometry === g.id
                      ? 'border-teal-600 bg-teal-50/80 text-teal-800 dark:border-teal-400 dark:bg-teal-950/40 dark:text-teal-200'
                      : 'border-slate-200 bg-slate-50/60 text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400'
                  }`}
                >
                  <div className="text-xs font-medium">{g.label}</div>
                  <div className="mt-0.5 font-mono text-[10px] opacity-80">{g.threshold}</div>
                </button>
              ))}
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Korsmeyer–Peppas power law strictly evaluates data points where{' '}
              <span className="font-mono font-medium text-teal-700 dark:text-teal-300">Mt/M∞ ≤ 0.60</span>.
            </p>
          </div>

          {/* Model Overlays Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
            <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              3. Model Overlays
            </h2>
            <div className="space-y-2">
              {(
                [
                  { id: 'korsmeyer_peppas', label: 'Korsmeyer–Peppas', eq: 'k·tⁿ' },
                  { id: 'first_order', label: 'First-Order', eq: 'Q∞(1−e⁻ᵏᵗ)' },
                  { id: 'higuchi', label: 'Higuchi', eq: 'k_H·√t' },
                  { id: 'zero_order', label: 'Zero-Order', eq: 'k₀·t' },
                ] as const
              ).map((m) => {
                const st = MODEL_STYLES[m.id];
                const swatch = isDark ? st.colorDark : st.colorLight;
                return (
                  <label
                    key={m.id}
                    className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-100 px-2.5 py-2 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={visibleModels[m.id]}
                        onChange={(e) =>
                          setVisibleModels((prev) => ({ ...prev, [m.id]: e.target.checked }))
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 accent-teal-600"
                      />
                      <span
                        className="inline-block h-0.5 w-4 rounded"
                        style={{ backgroundColor: swatch }}
                      />
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        {m.label}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {m.eq}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Right 75% Visual Stage */}
        <section className="min-w-0 space-y-4 lg:col-span-9">
          {errorMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Hero Plot Container */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    Controlled-Release Dissolution Profile
                  </h1>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {lastEngineUsed === 'backend' ? 'SciPy NLLS' : 'Browser NLLS (Offline Ready)'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Active series:{' '}
                  <span className="font-medium text-teal-700 dark:text-teal-300">
                    {dataset ? formatSeriesLabel(dataset.activeSeries) : '—'}
                  </span>
                  {fitResult && (
                    <span className="ml-2 font-mono tabular-nums">
                      · KP Window: {fitResult.korsmeyer_peppas_window.included_count} used /{' '}
                      {fitResult.korsmeyer_peppas_window.excluded_count} excluded (&gt;60%)
                    </span>
                  )}
                </p>
              </div>

              {/* Export Buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    heroChartRef.current?.exportPng(
                      'polymer-kinetics-profile.png',
                      isDark ? '#111827' : '#FFFFFF',
                      buildHeroOption(true)
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>PNG (300 DPI)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    heroChartRef.current?.exportSvg(
                      'polymer-kinetics-profile.svg',
                      buildHeroOption(true)
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Vector SVG</span>
                </button>
              </div>
            </div>

            <EChartPanel ref={heroChartRef} option={heroOption} height="448px" themeMode={theme} />
          </div>

          {/* Diagnostics + Residuals Row */}
          {fitResult && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              {/* Burst Release Diagnostic Callout + KP Summary */}
              <div className="min-w-0 space-y-3 xl:col-span-5">
                <div
                  className={`rounded-xl border p-4 ${
                    fitResult.burst_diagnostics.has_burst
                      ? 'border-amber-300/80 bg-amber-50/70 dark:border-amber-800/60 dark:bg-amber-950/25'
                      : 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/50 dark:bg-emerald-950/20'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {fitResult.burst_diagnostics.has_burst ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                          Burst Release Diagnostic
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                            fitResult.burst_diagnostics.has_burst
                              ? 'bg-amber-200/70 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                              : 'bg-emerald-200/70 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200'
                          }`}
                        >
                          {fitResult.burst_diagnostics.severity} burst
                        </span>
                        <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                          (burst if Q_early≥20% &amp; ratio≥2.2×, or ratio≥4.0×)
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {fitResult.burst_diagnostics.summary}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Residuals Mini-Plot */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
                  <div className="mb-1 flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Fit Residuals ({activeResidualModel?.name ?? '—'})
                    </h3>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      Obs − Pred (%)
                    </span>
                  </div>
                  <EChartPanel option={residualsOption} height="165px" themeMode={theme} />
                </div>
              </div>

              {/* Model Comparison Matrix */}
              <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] xl:col-span-7">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Kinetic Model Comparison Matrix
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      Korsmeyer–Peppas scored on n={fitResult.korsmeyer_peppas_window.included_count} points (Mt/M∞ ≤ 0.60); other models use all {fitResult.n_points} points.
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Click any row to inspect residuals
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="py-2 pr-2">Model</th>
                        <th className="px-1.5 py-2 text-right">R²</th>
                        <th className="px-1.5 py-2 text-right">RMSE</th>
                        <th className="px-1.5 py-2">Params</th>
                        <th className="px-1.5 py-2 text-center">Pts</th>
                        <th className="py-2 pl-1.5">Mechanism / Scope</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {fitResult.models.map((m) => {
                        const isBest = m.id === fitResult.best_model_id;
                        const isSelected = m.id === activeResidualModel?.id;
                        return (
                          <tr
                            key={m.id}
                            onClick={() => m.status === 'ok' && setSelectedResidualModel(m.id)}
                            className={`transition-colors ${
                              m.status === 'ok' ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40' : 'opacity-60'
                            } ${isSelected ? 'bg-teal-50/40 dark:bg-teal-950/20' : ''}`}
                          >
                            <td className="py-2.5 pr-2">
                              <div className="flex flex-wrap items-center gap-1 font-medium text-slate-900 dark:text-slate-100">
                                <span className="whitespace-nowrap">{m.name}</span>
                                {isBest && (
                                  <span className="whitespace-nowrap rounded bg-teal-600/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-700 dark:bg-teal-400/15 dark:text-teal-300">
                                    {m.id === 'korsmeyer_peppas' ? 'BEST (≤60% fit)' : 'BEST'}
                                  </span>
                                )}
                              </div>
                              <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                {m.equation}
                              </div>
                            </td>
                            <td className="px-1.5 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                              {m.r2 != null ? m.r2.toFixed(4) : '—'}
                            </td>
                            <td className="px-1.5 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {m.rmse != null ? `${m.rmse.toFixed(2)}%` : '—'}
                            </td>
                            <td className="px-1.5 py-2.5 font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                              {formatParamLines(m).map((line, i) => (
                                <div key={i} className="whitespace-nowrap">
                                  {line}
                                </div>
                              ))}
                            </td>
                            <td className="px-1.5 py-2.5 text-center font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                              {m.points_used ?? '—'}
                              {m.points_excluded ? ` (-${m.points_excluded})` : ''}
                            </td>
                            <td className="py-2.5 pl-1.5">
                              {m.mechanism ? (
                                <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                                  {m.mechanism}
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-600 dark:text-slate-300">
                                  {m.error ?? 'Full-curve empirical fit'}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
