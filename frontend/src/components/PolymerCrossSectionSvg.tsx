import { useMemo } from 'react';
import type { FormulationInput } from '../types/scientific';

interface PolymerCrossSectionSvgProps {
  formulation: FormulationInput;
  theme: 'light' | 'dark';
}

// Deterministic pseudo-random generator for stable spatial layout
function seeded(i: number, salt: number): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function PolymerCrossSectionSvg({ formulation, theme }: PolymerCrossSectionSvgProps) {
  const {
    nr_latex_phr,
    nanolignin_phr,
    mos2_nanosheets_phr,
    tannic_acid_phr,
    binary_accelerator_phr,
  } = formulation;

  const isDark = theme === 'dark';

  // Counts & visual density derived directly from formulation sliders
  const ligninCount = Math.min(48, Math.round(nanolignin_phr * 4.5));
  const mos2Count = Math.min(26, Math.round(mos2_nanosheets_phr * 6.5));
  const crosslinkCount = Math.min(36, Math.round(binary_accelerator_phr * 10));
  const exfoliationQuality = Math.min(1, tannic_acid_phr / Math.max(mos2_nanosheets_phr * 0.9, 0.8));

  const chains = useMemo(() => {
    return Array.from({ length: 14 }, (_, i) => {
      const y0 = 24 + i * 16;
      const amp = 7 + seeded(i, 1) * 5;
      const phase = seeded(i, 2) * 18;
      let d = `M 12 ${y0.toFixed(1)}`;
      for (let x = 32; x <= 508; x += 28) {
        const cy = y0 + Math.sin((x + phase) * 0.045) * amp;
        d += ` Q ${(x - 14).toFixed(1)} ${(y0 - amp * 0.8).toFixed(1)}, ${x.toFixed(1)} ${cy.toFixed(1)}`;
      }
      return d;
    });
  }, []);

  const crosslinks = useMemo(() => {
    return Array.from({ length: crosslinkCount }, (_, i) => {
      const x = 34 + seeded(i, 11) * 452;
      const y = 30 + seeded(i, 17) * 196;
      return { x, y };
    });
  }, [crosslinkCount]);

  const ligninParticles = useMemo(() => {
    return Array.from({ length: ligninCount }, (_, i) => {
      const x = 30 + seeded(i, 23) * 460;
      const y = 26 + seeded(i, 29) * 204;
      const r = 4.2 + seeded(i, 31) * 3.2;
      return { x, y, r };
    });
  }, [ligninCount]);

  const mos2Sheets = useMemo(() => {
    return Array.from({ length: mos2Count }, (_, i) => {
      const x = 44 + seeded(i, 41) * 432;
      const y = 34 + seeded(i, 43) * 188;
      // Tannic acid improves exfoliation -> thinner, wider separated sheets vs stacked agglomerates
      const angle = (seeded(i, 47) - 0.5) * (exfoliationQuality > 0.55 ? 42 : 18);
      const w = 22 + exfoliationQuality * 12;
      const stackGap = 2.4 + exfoliationQuality * 3.2;
      return { x, y, angle, w, stackGap };
    });
  }, [mos2Count, exfoliationQuality]);

  const matrixTintOpacity = Math.min(0.18, Math.max(0.04, (nr_latex_phr - 80) * 0.003));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            Elastomer Matrix Cross-Section (Live Formulation Morphology)
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Schematic dispersion of nanolignin, tannic acid–exfoliated MoS₂ nanosheets &amp; binary sulfur crosslinks
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
          <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            Exfoliation Index (heuristic): {(exfoliationQuality * 100).toFixed(0)}%
          </span>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200/80 bg-slate-50 dark:border-slate-800 dark:bg-[#0B1120]">
        <svg
          viewBox="0 0 520 256"
          className="h-auto w-full"
          role="img"
          aria-label="Animated polymer nanocomposite matrix cross-section"
        >
          <defs>
            <linearGradient id="nrMatrixGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={isDark ? '#0F172A' : '#F8FAFC'} />
              <stop offset="100%" stopColor={isDark ? '#132033' : '#EEF2F6'} />
            </linearGradient>
            <radialGradient id="taHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#0D9488" stopOpacity={0.28 * exfoliationQuality + 0.04} />
              <stop offset="100%" stopColor="#0D9488" stopOpacity="0" />
            </radialGradient>
          </defs>

          <rect x="0" y="0" width="520" height="256" fill="url(#nrMatrixGrad)" />
          <rect
            x="0"
            y="0"
            width="520"
            height="256"
            fill={isDark ? '#2DD4BF' : '#0D9488'}
            opacity={matrixTintOpacity * 0.25}
          />

          {/* Natural rubber polyisoprene chains */}
          <g fill="none" stroke={isDark ? '#334155' : '#CBD5E1'} strokeWidth="1.4" opacity="0.85">
            {chains.map((d, idx) => (
              <path key={idx} d={d} />
            ))}
          </g>

          {/* Binary accelerator sulfur crosslink nodes */}
          <g>
            {crosslinks.map((c, idx) => (
              <g key={`x-${idx}`} transform={`translate(${c.x.toFixed(1)}, ${c.y.toFixed(1)})`}>
                <line
                  x1="-5.5"
                  y1="-4.5"
                  x2="5.5"
                  y2="4.5"
                  stroke={isDark ? '#38BDF8' : '#0369A1'}
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  opacity="0.88"
                />
                <circle r="2.7" fill={isDark ? '#38BDF8' : '#0369A1'} opacity="0.95" />
              </g>
            ))}
          </g>

          {/* Nanolignin spherical bio-nanoparticles */}
          <g>
            {ligninParticles.map((p, idx) => (
              <circle
                key={`lig-${idx}`}
                cx={p.x.toFixed(1)}
                cy={p.y.toFixed(1)}
                r={p.r.toFixed(1)}
                fill={isDark ? '#F59E0B' : '#D97706'}
                fillOpacity="0.82"
                stroke={isDark ? '#FDE68A' : '#92400E'}
                strokeWidth="0.9"
              >
                <animate
                  attributeName="cy"
                  values={`${p.y.toFixed(1)};${(p.y + (idx % 2 === 0 ? 1.8 : -1.8)).toFixed(1)};${p.y.toFixed(1)}`}
                  dur={`${3.5 + (idx % 4) * 0.6}s`}
                  repeatCount="indefinite"
                />
              </circle>
            ))}
          </g>

          {/* Exfoliated 2D MoS2 nanosheets + Tannic Acid polyphenol interfacial halo */}
          <g>
            {mos2Sheets.map((s, idx) => (
              <g
                key={`mos2-${idx}`}
                transform={`translate(${s.x.toFixed(1)}, ${s.y.toFixed(1)}) rotate(${s.angle.toFixed(1)})`}
              >
                {tannic_acid_phr > 0.1 && (
                  <ellipse cx="0" cy="0" rx={s.w * 0.85} ry={10} fill="url(#taHalo)" />
                )}
                <line
                  x1={-s.w / 2}
                  y1={-s.stackGap / 2}
                  x2={s.w / 2}
                  y2={-s.stackGap / 2}
                  stroke={isDark ? '#2DD4BF' : '#0F766E'}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <line
                  x1={-s.w * 0.44}
                  y1={s.stackGap / 2}
                  x2={s.w * 0.44}
                  y2={s.stackGap / 2}
                  stroke={isDark ? '#5EEAD4' : '#14B8A6'}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
              </g>
            ))}
          </g>
          <text
            x="510"
            y="247"
            textAnchor="end"
            fontSize="9.5"
            fontFamily="JetBrains Mono, monospace"
            fill={isDark ? '#94A3B8' : '#475569'}
            opacity="0.85"
          >
            Schematic · not to scale
          </text>
        </svg>
      </div>

      {/* Legend */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-700 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-600 dark:bg-amber-400" />
          Nanolignin ({nanolignin_phr.toFixed(1)} phr)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-1 w-4 rounded bg-teal-700 dark:bg-teal-300" />
          MoS₂ Nanosheets ({mos2_nanosheets_phr.toFixed(1)} phr)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-teal-500/35 ring-1 ring-teal-500/50" />
          Tannic Acid Interphase ({tannic_acid_phr.toFixed(1)} phr)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-sky-700 dark:bg-sky-400" />
          Sulfur Crosslinks ({binary_accelerator_phr.toFixed(1)} phr)
        </span>
      </div>
    </div>
  );
}
