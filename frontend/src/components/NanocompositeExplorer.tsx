import { useEffect, useMemo, useRef, useState } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import { AlertTriangle, FlaskConical, RotateCcw, Upload } from 'lucide-react';
import { EChartPanel } from './EChartPanel';
import { PolymerCrossSectionSvg } from './PolymerCrossSectionSvg';
import { predictNanocompositeHybrid } from '../lib/apiClient';
import { parseScientificCsv } from '../lib/csvParser';
import { BrowserNanocompositeSurrogate } from '../lib/nanocompositeFallback';
import type {
  BackendConnectionConfig,
  EngineMode,
  FormulationInput,
  NanocompositePredictResponse,
} from '../types/scientific';

interface NanocompositeExplorerProps {
  theme: 'light' | 'dark';
  engineMode: EngineMode;
  backendConfig: BackendConnectionConfig;
}

const DEFAULT_FORMULATION: FormulationInput = {
  nr_latex_phr: 100,
  nanolignin_phr: 4.0,
  mos2_nanosheets_phr: 1.5,
  tannic_acid_phr: 1.5,
  binary_accelerator_phr: 1.5,
};

const SLIDER_SPECS: Array<{
  key: keyof FormulationInput;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  hint: string;
}> = [
  {
    key: 'nanolignin_phr',
    label: 'Nanolignin',
    unit: 'phr',
    min: 0,
    max: 10,
    step: 0.5,
    hint: 'Bio-derived reinforcing & UV/barrier filler',
  },
  {
    key: 'mos2_nanosheets_phr',
    label: 'MoS₂ Nanosheets',
    unit: 'phr',
    min: 0,
    max: 4,
    step: 0.1,
    hint: '2D antibacterial & modulus enhancer',
  },
  {
    key: 'tannic_acid_phr',
    label: 'Tannic Acid',
    unit: 'phr',
    min: 0,
    max: 3,
    step: 0.1,
    hint: 'Green exfoliating & polyphenol agent',
  },
  {
    key: 'binary_accelerator_phr',
    label: 'Binary Accelerator',
    unit: 'phr',
    min: 0.8,
    max: 3.0,
    step: 0.1,
    hint: 'Controls sulfur cure rate (t90)',
  },
];

export function NanocompositeExplorer({
  theme,
  engineMode,
  backendConfig,
}: NanocompositeExplorerProps) {
  const [formulation, setFormulation] = useState<FormulationInput>(DEFAULT_FORMULATION);
  const [browserSurrogate, setBrowserSurrogate] = useState<BrowserNanocompositeSurrogate | null>(null);
  const [prediction, setPrediction] = useState<NanocompositePredictResponse | null>(null);
  const [lastEngineUsed, setLastEngineUsed] = useState<'backend' | 'browser'>('browser');
  const [calibrationStatus, setCalibrationStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const resp = await fetch(`${import.meta.env.BASE_URL}samples/nr_nanocomposite_demo.csv`);
        if (!resp.ok) throw new Error('Failed to load nanocomposite demo CSV.');
        const text = await resp.text();
        const parsed = parseScientificCsv(text);
        if (!cancelled) {
          setBrowserSurrogate(
            new BrowserNanocompositeSurrogate(
              parsed.rows,
              'Illustrative Baseline Dataset (demo CSV)',
              true
            )
          );
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to initialize surrogate data.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await predictNanocompositeHybrid(
        formulation,
        backendConfig,
        engineMode === 'connected',
        browserSurrogate
      );
      if (!cancelled && res) {
        setPrediction(res.data);
        setLastEngineUsed(res.engine);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [formulation, engineMode, backendConfig, browserSurrogate]);

  const handleLabCsvUpload = async (file: File) => {
    setErrorMsg(null);
    setCalibrationStatus(null);
    try {
      const text = await file.text();
      const parsed = parseScientificCsv(text);
      const localSurrogate = new BrowserNanocompositeSurrogate(parsed.rows, file.name, false);
      setBrowserSurrogate(localSurrogate);

      if (engineMode === 'connected') {
        const formData = new FormData();
        formData.append('file', file);
        const headers: Record<string, string> = {};
        if (backendConfig.apiKey.trim()) headers['X-API-Key'] = backendConfig.apiKey.trim();
        const resp = await fetch(`${backendConfig.url}/api/nanocomposite/train`, {
          method: 'POST',
          headers,
          body: formData,
        });
        if (!resp.ok) {
          const detail = await resp.text();
          throw new Error(detail || 'Backend training failed.');
        }
      }
      setCalibrationStatus(`Calibrated on ${file.name} (N=${parsed.rows.length})`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse nanocomposite CSV.');
    }
  };

  const isDark = theme === 'dark';

  const radarOption = useMemo<EChartsCoreOption>(() => {
    if (!prediction) return {};
    const p = prediction.predictions;
    const mutedColor = isDark ? '#94A3B8' : '#475569';
    const textColor = isDark ? '#E2E8F0' : '#0F172A';
    const gridColor = isDark ? '#1E293B' : '#E2E8F0';
    const surfaceBg = isDark ? '#111827' : '#FFFFFF';

    // Cure speed score: faster t90 = higher score (normalized on 6..16 min)
    const cureSpeed = (t90: number) => Math.max(0, Math.min(100, ((16 - t90) / 10) * 100));

    return {
      animationDuration: 200,
      tooltip: {
        backgroundColor: surfaceBg,
        borderColor: gridColor,
        textStyle: { color: textColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
      },
      legend: {
        bottom: 0,
        textStyle: { color: mutedColor, fontSize: 11 },
      },
      radar: {
        radius: '66%',
        center: ['50%', '48%'],
        splitNumber: 4,
        indicator: [
          { name: 'Tensile (MPa)', max: 35 },
          { name: '300% Modulus', max: 5 },
          { name: 'Elongation (%)', max: 800 },
          { name: 'Cure Speed\n(outward = faster)', max: 100 },
          { name: 'Antimicrobial', max: 100 },
        ],
        axisName: { color: mutedColor, fontSize: 10.5, lineHeight: 13 },
        splitArea: { areaStyle: { color: isDark ? ['#0F172A', '#111827'] : ['#F8FAFC', '#FFFFFF'] } },
        splitLine: { lineStyle: { color: gridColor } },
        axisLine: { lineStyle: { color: gridColor } },
      },
      series: [
        {
          type: 'radar',
          data: [
            {
              name: 'Active Formulation',
              value: [
                p.tensile_strength_mpa.value,
                p.modulus_300_mpa.value,
                p.elongation_break_pct.value,
                Number(cureSpeed(p.cure_time_t90_min.value).toFixed(1)),
                Number((p.antimicrobial_index.value * 100).toFixed(1)),
              ],
              areaStyle: { color: isDark ? 'rgba(45, 212, 191, 0.22)' : 'rgba(13, 148, 136, 0.22)' },
              lineStyle: { color: isDark ? '#2DD4BF' : '#0D9488', width: 2.2 },
              itemStyle: { color: isDark ? '#2DD4BF' : '#0D9488' },
            },
            {
              name: 'Neat NR Baseline',
              value: [
                p.tensile_strength_mpa.baseline,
                p.modulus_300_mpa.baseline,
                p.elongation_break_pct.baseline,
                Number(cureSpeed(p.cure_time_t90_min.baseline).toFixed(1)),
                Number((p.antimicrobial_index.baseline * 100).toFixed(1)),
              ],
              areaStyle: { color: 'rgba(217, 119, 6, 0.1)' },
              lineStyle: { color: '#D97706', width: 1.8, type: 'dashed' },
              itemStyle: { color: '#D97706' },
            },
          ],
        },
      ],
    };
  }, [prediction, isDark]);

  const metricCards = prediction
    ? [
        {
          label: 'Tensile Strength',
          unit: 'MPa',
          data: prediction.predictions.tensile_strength_mpa,
          decimals: 2,
          higherBetter: true,
          clampUnitInterval: false,
        },
        {
          label: '300% Modulus',
          unit: 'MPa',
          data: prediction.predictions.modulus_300_mpa,
          decimals: 2,
          higherBetter: true,
          clampUnitInterval: false,
        },
        {
          label: 'Elongation at Break',
          unit: '%',
          data: prediction.predictions.elongation_break_pct,
          decimals: 0,
          higherBetter: true,
          clampUnitInterval: false,
        },
        {
          label: 'Cure Time (t₉₀)',
          unit: 'min',
          data: prediction.predictions.cure_time_t90_min,
          decimals: 2,
          higherBetter: false,
          clampUnitInterval: false,
        },
        {
          label: 'Antimicrobial Index',
          unit: '0–1',
          data: prediction.predictions.antimicrobial_index,
          decimals: 2,
          higherBetter: true,
          clampUnitInterval: true,
        },
      ]
    : [];

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-4 sm:px-6">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Formulation Sliders */}
        <aside className="min-w-0 space-y-4 lg:col-span-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  NR Nanocomposite Formulation
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tune filler &amp; green exfoliant loadings (phr)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormulation(DEFAULT_FORMULATION)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>

            {/* Presets */}
            <div className="mb-4 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setFormulation({
                    nr_latex_phr: 100,
                    nanolignin_phr: 0,
                    mos2_nanosheets_phr: 0,
                    tannic_acid_phr: 0,
                    binary_accelerator_phr: 1.5,
                  })
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-teal-500/50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 cursor-pointer"
              >
                Neat NR
              </button>
              <button
                type="button"
                onClick={() => setFormulation(DEFAULT_FORMULATION)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-teal-500/50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 cursor-pointer"
              >
                Balanced Hybrid
              </button>
              <button
                type="button"
                onClick={() =>
                  setFormulation({
                    nr_latex_phr: 100,
                    nanolignin_phr: 5.0,
                    mos2_nanosheets_phr: 2.5,
                    tannic_acid_phr: 2.0,
                    binary_accelerator_phr: 2.0,
                  })
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-teal-500/50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 cursor-pointer"
              >
                High Antimicrobial
              </button>
            </div>

            {/* Fixed NR Matrix Base + Variable Sliders */}
            <div className="mb-3.5 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800/70">
              <div>
                <div className="font-medium text-slate-800 dark:text-slate-200">NR Latex Matrix</div>
                <div className="text-[10px] text-slate-600 dark:text-slate-300">
                  Fixed base reference (phr = parts per hundred rubber)
                </div>
              </div>
              <span className="shrink-0 rounded bg-teal-600/10 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-teal-800 dark:bg-teal-400/15 dark:text-teal-300">
                100.0 phr
              </span>
            </div>

            <div className="space-y-3.5">
              {SLIDER_SPECS.map((s) => {
                const bounds = prediction?.feature_bounds?.[s.key];
                const val = formulation[s.key];
                const isOod = bounds ? val < bounds[0] - 1e-6 || val > bounds[1] + 1e-6 : false;
                return (
                  <div key={s.key}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <label htmlFor={`slider-${s.key}`} className="font-medium text-slate-800 dark:text-slate-200">
                        {s.label}
                      </label>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          isOod ? 'text-amber-600 dark:text-amber-400' : 'text-teal-700 dark:text-teal-300'
                        }`}
                      >
                        {val.toFixed(1)} {s.unit}
                      </span>
                    </div>
                    <input
                      id={`slider-${s.key}`}
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={val}
                      onChange={(e) =>
                        setFormulation((prev) => ({
                          ...prev,
                          [s.key]: Number(e.target.value),
                        }))
                      }
                      className="lab-slider w-full"
                    />
                    <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-300">
                      <span>{s.hint}</span>
                      {bounds && (
                        <span className="font-mono font-medium tabular-nums">
                          train: {bounds[0]}–{bounds[1]}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Lab Calibration Upload */}
            <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Calibrate with Lab CSV</span>
                </button>
                <a
                  href={`${import.meta.env.BASE_URL}samples/nanocomposite_upload_template.csv`}
                  download="nanocomposite_upload_template.csv"
                  className="text-[11px] font-medium text-teal-600 hover:underline dark:text-teal-400"
                >
                  Template CSV
                </a>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleLabCsvUpload(f);
                  }}
                />
              </div>

              {prediction && (
                <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                  <div>
                    <div className="font-medium">{prediction.model_info.badge}</div>
                    <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {lastEngineUsed === 'backend' ? 'scikit-learn GP' : 'Browser RBF GP'}
                      {calibrationStatus ? ` · ${calibrationStatus}` : ''}
                    </div>
                  </div>
                </div>
              )}

              {prediction?.ood_warning && (
                <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    Out-of-distribution warning:{' '}
                    {prediction.ood_flags.map((f) => `${f.feature} (${f.value})`).join(', ')} outside
                    training bounds. Uncertainty bands widened.
                  </span>
                </div>
              )}

              {errorMsg && (
                <div className="mt-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                  {errorMsg}
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Right Visual Stage */}
        <section className="min-w-0 space-y-4 lg:col-span-8">
          <PolymerCrossSectionSvg formulation={formulation} theme={theme} />

          {/* Property Prediction Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {metricCards.map((c) => {
              const delta = c.data.value - c.data.baseline;
              const positiveOutcome = c.higherBetter ? delta >= 0 : delta <= 0;
              const clampedLo = c.clampUnitInterval ? Math.max(0, c.data.value - c.data.std) : null;
              const clampedHi = c.clampUnitInterval ? Math.min(1, c.data.value + c.data.std) : null;
              return (
                <div
                  key={c.label}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#111827]"
                >
                  <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {c.label}
                  </div>
                  <div className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
                    <span className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                      {c.data.value.toFixed(c.decimals)}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{c.unit}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-[10px] tabular-nums">
                    <span className="whitespace-nowrap text-slate-600 dark:text-slate-300">
                      {c.clampUnitInterval && clampedLo != null && clampedHi != null
                        ? `[${clampedLo.toFixed(2)}–${clampedHi.toFixed(2)}]`
                        : `±${c.data.std.toFixed(c.decimals === 0 ? 1 : 2)} σ`}
                    </span>
                    <span
                      className={`whitespace-nowrap ${
                        positiveOutcome
                          ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                          : 'font-semibold text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {delta >= 0 ? '+' : ''}
                      {delta.toFixed(c.decimals)} vs neat
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Radar + % Change vs Neat NR Baseline */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Multi-Property Radar &amp; % Change vs. Neat Natural Rubber Baseline
              </h3>
              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                Demo Surrogate · Cure Speed outward = faster t₉₀
              </span>
            </div>
            <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-6">
                <EChartPanel option={radarOption} height="310px" themeMode={theme} />
              </div>
              <div className="min-w-0 space-y-2.5 lg:col-span-6">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  % Change vs. Neat NR Baseline
                </div>
                {metricCards.map((c) => {
                  const pct =
                    c.data.baseline !== 0
                      ? ((c.data.value - c.data.baseline) / Math.abs(c.data.baseline)) * 100
                      : 0;
                  const favorable = c.higherBetter ? pct >= 0 : pct <= 0;
                  const barWidth = Math.min(100, Math.abs(pct) / 2);
                  return (
                    <div
                      key={`bar-${c.label}`}
                      className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/50"
                    >
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {c.label}
                        </span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            favorable
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {pct >= 0 ? '+' : ''}
                          {pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${
                            favorable
                              ? 'bg-teal-600 dark:bg-teal-400'
                              : 'bg-amber-600 dark:bg-amber-400'
                          }`}
                          style={{ width: `${Math.max(barWidth, 4)}%` }}
                        />
                      </div>
                      <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-slate-600 dark:text-slate-300">
                        <span>Neat: {c.data.baseline.toFixed(c.decimals)}</span>
                        <span>Active: {c.data.value.toFixed(c.decimals)} {c.unit}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
