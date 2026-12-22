import type {
  BurstDiagnostics,
  CurvePoint,
  GeometryType,
  KineticModelResult,
  KineticsFitResponse,
} from '../types/scientific';

const GEOMETRY_THRESHOLDS: Record<GeometryType, [number, number]> = {
  slab: [0.5, 1.0],
  cylinder: [0.45, 0.89],
  sphere: [0.43, 0.85],
};

export function classifyTransportMechanism(n: number | null | undefined, geometry: GeometryType): string {
  if (n == null || !Number.isFinite(n)) {
    return 'Undetermined (insufficient data)';
  }
  const [fickianLimit, caseIILimit] = GEOMETRY_THRESHOLDS[geometry];
  if (n <= fickianLimit + 1e-6) {
    return 'Fickian diffusion (Case I)';
  }
  if (n < caseIILimit - 1e-6) {
    return 'Anomalous (non-Fickian) transport';
  }
  if (n <= caseIILimit + 0.08) {
    return 'Case II (zero-order relaxational) transport';
  }
  return 'Super Case II transport';
}

function round(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function computeMetrics(yTrue: number[], yPred: number[], nParams: number) {
  const n = yTrue.length;
  let rss = 0;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += yTrue[i];
  mean /= Math.max(n, 1);

  let tss = 0;
  for (let i = 0; i < n; i++) {
    const res = yTrue[i] - yPred[i];
    rss += res * res;
    const diff = yTrue[i] - mean;
    tss += diff * diff;
  }
  const r2 = tss > 1e-12 ? 1 - rss / tss : rss < 1e-12 ? 1 : 0;
  const adjR2 = n > nParams + 1 && tss > 1e-12 ? 1 - ((1 - r2) * (n - 1)) / (n - nParams - 1) : r2;
  const rmse = Math.sqrt(rss / Math.max(n, 1));
  return {
    r2: round(r2, 6),
    adj_r2: round(adjR2, 6),
    rmse: round(rmse, 6),
    rss: round(rss, 6),
  };
}

function clamp(val: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, val));
}

/**
 * Damped Levenberg-Marquardt optimizer for 2-parameter bounded nonlinear least squares.
 */
function fitLevenbergMarquardt2D(
  t: number[],
  y: number[],
  fn: (ti: number, p0: number, p1: number) => number,
  init: [number, number],
  lower: [number, number],
  upper: [number, number],
  maxIter = 200
): [number, number] {
  let p0 = clamp(init[0], lower[0], upper[0]);
  let p1 = clamp(init[1], lower[1], upper[1]);
  let lambda = 1e-3;

  const evalRss = (a: number, b: number) => {
    let s = 0;
    for (let i = 0; i < t.length; i++) {
      const r = y[i] - fn(t[i], a, b);
      s += r * r;
    }
    return s;
  };

  let currentRss = evalRss(p0, p1);

  for (let iter = 0; iter < maxIter; iter++) {
    let j00 = 0;
    let j01 = 0;
    let j11 = 0;
    let g0 = 0;
    let g1 = 0;

    const eps0 = Math.max(Math.abs(p0) * 1e-6, 1e-7);
    const eps1 = Math.max(Math.abs(p1) * 1e-6, 1e-7);

    for (let i = 0; i < t.length; i++) {
      const f = fn(t[i], p0, p1);
      const r = y[i] - f;
      const df0 = (fn(t[i], clamp(p0 + eps0, lower[0], upper[0]), p1) - f) / eps0;
      const df1 = (fn(t[i], p0, clamp(p1 + eps1, lower[1], upper[1])) - f) / eps1;
      j00 += df0 * df0;
      j01 += df0 * df1;
      j11 += df1 * df1;
      g0 += df0 * r;
      g1 += df1 * r;
    }

    const a00 = j00 + lambda * (j00 + 1e-6);
    const a11 = j11 + lambda * (j11 + 1e-6);
    const det = a00 * a11 - j01 * j01;
    if (Math.abs(det) < 1e-18) break;

    const dp0 = (a11 * g0 - j01 * g1) / det;
    const dp1 = (a00 * g1 - j01 * g0) / det;

    const cand0 = clamp(p0 + dp0, lower[0], upper[0]);
    const cand1 = clamp(p1 + dp1, lower[1], upper[1]);
    const candRss = evalRss(cand0, cand1);

    if (candRss < currentRss) {
      const relImprove = (currentRss - candRss) / Math.max(currentRss, 1e-12);
      p0 = cand0;
      p1 = cand1;
      currentRss = candRss;
      lambda = Math.max(lambda * 0.3, 1e-9);
      if (relImprove < 1e-10 && Math.abs(dp0) < 1e-8 && Math.abs(dp1) < 1e-8) {
        break;
      }
    } else {
      lambda = Math.min(lambda * 5.0, 1e8);
      if (lambda >= 1e7) break;
    }
  }

  return [p0, p1];
}

export function detectBurstRelease(times: number[], releasePct: number[]): BurstDiagnostics {
  if (times.length < 3) {
    return {
      has_burst: false,
      early_window_days: times.length ? times[times.length - 1] : 0,
      early_release_pct: releasePct.length ? releasePct[releasePct.length - 1] : 0,
      early_rate_pct_per_day: 0,
      steady_rate_pct_per_day: 0,
      burst_ratio: 1,
      severity: 'none',
      summary: 'Insufficient points for burst diagnostics.',
    };
  }

  const maxT = times[times.length - 1];
  const earlyCutoff = Math.min(3.0, Math.max(1.0, maxT * 0.12));
  let earlyIdx = -1;
  for (let i = 0; i < times.length; i++) {
    if (times[i] <= earlyCutoff) earlyIdx = i;
  }
  if (earlyIdx < 0) earlyIdx = 0;
  if (earlyIdx === times.length - 1 && times.length >= 3) {
    earlyIdx = Math.max(0, Math.floor(times.length / 3) - 1);
  }

  const tEarly = Math.max(times[earlyIdx], 1e-6);
  const qEarly = releasePct[earlyIdx];
  const earlyRate = qEarly / tEarly;

  const dtSteady = Math.max(times[times.length - 1] - times[earlyIdx], 1e-6);
  const dqSteady = Math.max(releasePct[releasePct.length - 1] - releasePct[earlyIdx], 0);
  const steadyRate = dqSteady / dtSteady;

  const ratio = earlyRate / Math.max(steadyRate, 1e-6);
  const hasBurst = (qEarly >= 20.0 && ratio >= 2.2) || ratio >= 4.0;
  let severity: BurstDiagnostics['severity'] = 'low';
  if (ratio >= 5.0 || (qEarly >= 28.0 && ratio >= 2.5)) {
    severity = 'high';
  } else if (hasBurst) {
    severity = 'moderate';
  }

  return {
    has_burst: hasBurst,
    early_window_days: round(tEarly, 4),
    early_release_pct: round(qEarly, 4),
    early_rate_pct_per_day: round(earlyRate, 4),
    steady_rate_pct_per_day: round(steadyRate, 4),
    burst_ratio: round(ratio, 3),
    severity,
    summary: `${qEarly.toFixed(1)}% released by day ${Number(tEarly.toFixed(2))} (${earlyRate.toFixed(2)}%/day vs ${steadyRate.toFixed(2)}%/day steady rate; ratio ${ratio.toFixed(1)}x).`,
  };
}

export function fitKineticsBrowser(
  timesIn: number[],
  releasePctIn: number[],
  geometry: GeometryType = 'slab',
  mInf = 100.0
): KineticsFitResponse {
  if (timesIn.length !== releasePctIn.length) {
    throw new Error('Time and release arrays must have identical lengths.');
  }
  if (timesIn.length < 3) {
    throw new Error('At least 3 valid data points are required for kinetic model fitting.');
  }
  if (mInf <= 0) {
    throw new Error('m_inf must be positive.');
  }

  const pairs = timesIn
    .map((t, idx) => ({ t: Number(t), y: Number(releasePctIn[idx]) }))
    .sort((a, b) => a.t - b.t);

  for (const p of pairs) {
    if (!Number.isFinite(p.t) || !Number.isFinite(p.y)) {
      throw new Error('Time and release values must be finite numbers.');
    }
    if (p.t < 0) throw new Error('Time values must be non-negative.');
    if (p.y < 0 || p.y > 120) throw new Error('Cumulative release percentage must be between 0 and 120.');
  }

  const times = pairs.map((p) => p.t);
  const release = pairs.map((p) => p.y);
  const maxT = Math.max(...times);
  const nGrid = 120;
  const gridT = Array.from({ length: nGrid }, (_, i) => (maxT > 0 ? (i / (nGrid - 1)) * maxT : i / (nGrid - 1)));

  const models: KineticModelResult[] = [];

  // 1. Zero-Order: Q(t) = k0 * t
  {
    let num = 0;
    let den = 0;
    for (let i = 0; i < times.length; i++) {
      num += times[i] * release[i];
      den += times[i] * times[i];
    }
    const k0 = clamp(den > 1e-12 ? num / den : 0, 0, 500);
    const yHat = times.map((t) => k0 * t);
    const metrics = computeMetrics(release, yHat, 1);
    const curve: CurvePoint[] = gridT.map((t) => ({ t: round(t, 4), y: round(k0 * t, 4) }));
    models.push({
      id: 'zero_order',
      name: 'Zero-Order',
      equation: 'Q(t) = k₀ · t',
      status: 'ok',
      params: { k0: round(k0, 6) },
      ...metrics,
      residuals: release.map((y, i) => round(y - yHat[i], 4)),
      curve,
      points_used: times.length,
      points_excluded: 0,
    });
  }

  // 2. First-Order: Q(t) = Qinf * (1 - exp(-k1 * t))
  {
    const maxY = Math.max(...release, 1.0);
    const lower: [number, number] = [Math.max(maxY * 0.5, 1.0), 1e-6];
    const upper: [number, number] = [150.0, 25.0];
    const fn = (t: number, qInf: number, k1: number) => qInf * (1 - Math.exp(-k1 * t));

    let bestParams: [number, number] = [Math.max(maxY, 90.0), 0.05];
    let bestRss = Infinity;
    for (const kGuess of [0.01, 0.05, 0.15, 0.5, 1.5]) {
      const cand = fitLevenbergMarquardt2D(times, release, fn, [Math.max(maxY, 90), kGuess], lower, upper);
      const rss = times.reduce((acc, ti, i) => acc + (release[i] - fn(ti, cand[0], cand[1])) ** 2, 0);
      if (rss < bestRss) {
        bestRss = rss;
        bestParams = cand;
      }
    }

    const [qInf, k1] = bestParams;
    const yHat = times.map((t) => fn(t, qInf, k1));
    const metrics = computeMetrics(release, yHat, 2);
    models.push({
      id: 'first_order',
      name: 'First-Order',
      equation: 'Q(t) = Q∞ · (1 − e^(−k₁·t))',
      status: 'ok',
      params: { Qinf: round(qInf, 4), k1: round(k1, 6) },
      ...metrics,
      residuals: release.map((y, i) => round(y - yHat[i], 4)),
      curve: gridT.map((t) => ({ t: round(t, 4), y: round(fn(t, qInf, k1), 4) })),
      points_used: times.length,
      points_excluded: 0,
    });
  }

  // 3. Higuchi: Q(t) = kH * sqrt(t)
  {
    let num = 0;
    let den = 0;
    for (let i = 0; i < times.length; i++) {
      const sq = Math.sqrt(Math.max(times[i], 0));
      num += sq * release[i];
      den += times[i];
    }
    const kH = clamp(den > 1e-12 ? num / den : 0, 0, 1000);
    const yHat = times.map((t) => kH * Math.sqrt(Math.max(t, 0)));
    const metrics = computeMetrics(release, yHat, 1);
    models.push({
      id: 'higuchi',
      name: 'Higuchi',
      equation: 'Q(t) = k_H · √t',
      status: 'ok',
      params: { kH: round(kH, 6) },
      ...metrics,
      residuals: release.map((y, i) => round(y - yHat[i], 4)),
      curve: gridT.map((t) => ({ t: round(t, 4), y: round(kH * Math.sqrt(Math.max(t, 0)), 4) })),
      points_used: times.length,
      points_excluded: 0,
    });
  }

  // 4. Korsmeyer-Peppas: Mt/Minf = k * t^n strictly restricted to Mt/Minf <= 0.60
  const fractions = release.map((r) => r / mInf);
  const kpIncludedMask = fractions.map((f, i) => f <= 0.6 + 1e-9 && times[i] > 0 && f > 0);
  const kpExcludedMask = fractions.map((f) => f > 0.6 + 1e-9);

  const kpIncludedPoints = times
    .map((t, i) => ({ time_days: t, release_pct: release[i], fraction: round(fractions[i], 4), inc: kpIncludedMask[i] }))
    .filter((p) => p.inc)
    .map(({ time_days, release_pct, fraction }) => ({ time_days, release_pct, fraction }));

  const kpExcludedPoints = times
    .map((t, i) => ({ time_days: t, release_pct: release[i], fraction: round(fractions[i], 4), exc: kpExcludedMask[i] }))
    .filter((p) => p.exc)
    .map(({ time_days, release_pct, fraction }) => ({ time_days, release_pct, fraction }));

  if (kpIncludedPoints.length >= 2) {
    const tKp = kpIncludedPoints.map((p) => p.time_days);
    const fKp = kpIncludedPoints.map((p) => p.release_pct / mInf);

    // Log-log OLS initial guess
    const logT = tKp.map((v) => Math.log(v));
    const logF = fKp.map((v) => Math.log(v));
    const meanLt = logT.reduce((a, b) => a + b, 0) / logT.length;
    const meanLf = logF.reduce((a, b) => a + b, 0) / logF.length;
    let cov = 0;
    let varT = 0;
    for (let i = 0; i < logT.length; i++) {
      cov += (logT[i] - meanLt) * (logF[i] - meanLf);
      varT += (logT[i] - meanLt) ** 2;
    }
    const nInit = varT > 1e-9 ? clamp(cov / varT, 0.05, 1.8) : 0.5;
    const kInit = varT > 1e-9 ? clamp(Math.exp(meanLf - nInit * meanLt), 1e-5, 2.0) : 0.1;

    const kpFn = (ti: number, kVal: number, nVal: number) => kVal * Math.pow(Math.max(ti, 1e-9), nVal);
    const [kKp, nExp] = fitLevenbergMarquardt2D(tKp, fKp, kpFn, [kInit, nInit], [1e-6, 0.01], [5.0, 2.5]);

    const yKpPct = fKp.map((f) => f * mInf);
    const yHatPct = tKp.map((ti) => kpFn(ti, kKp, nExp) * mInf);
    const metrics = computeMetrics(yKpPct, yHatPct, 2);
    const mech = classifyTransportMechanism(nExp, geometry);

    const residualsAll = times.map((ti, i) =>
      kpIncludedMask[i] ? round(release[i] - kpFn(ti, kKp, nExp) * mInf, 4) : null
    );

    models.push({
      id: 'korsmeyer_peppas',
      name: 'Korsmeyer-Peppas',
      equation: 'Mt/M∞ = k · tⁿ (Mt/M∞ ≤ 0.60)',
      status: 'ok',
      params: { k: round(kKp, 6), n: round(nExp, 4) },
      mechanism: mech,
      ...metrics,
      residuals: residualsAll,
      curve: gridT.map((t) => ({
        t: round(t, 4),
        y: round(Math.min(kpFn(t, kKp, nExp) * mInf, 110.0), 4),
      })),
      points_used: kpIncludedPoints.length,
      points_excluded: kpExcludedPoints.length,
    });
  } else {
    models.push({
      id: 'korsmeyer_peppas',
      name: 'Korsmeyer-Peppas',
      equation: 'Mt/M∞ = k · tⁿ (Mt/M∞ ≤ 0.60)',
      status: 'insufficient_points',
      error: 'Fewer than 2 positive-time points satisfy Mt/M∞ ≤ 0.60.',
      points_used: kpIncludedPoints.length,
      points_excluded: kpExcludedPoints.length,
    });
  }

  const validModels = models.filter((m) => m.status === 'ok' && m.r2 != null);
  validModels.sort((a, b) => (b.r2 ?? -Infinity) - (a.r2 ?? -Infinity) || (a.rmse ?? Infinity) - (b.rmse ?? Infinity));
  const best = validModels[0] ?? null;

  return {
    geometry,
    m_inf: mInf,
    n_points: times.length,
    observed: times.map((t, i) => ({ time_days: t, release_pct: release[i] })),
    models,
    best_model_id: best ? best.id : null,
    best_model_name: best ? best.name : null,
    korsmeyer_peppas_window: {
      threshold_fraction: 0.6,
      threshold_pct: round(0.6 * mInf, 2),
      included_count: kpIncludedPoints.length,
      excluded_count: kpExcludedPoints.length,
      included_points: kpIncludedPoints,
      excluded_points: kpExcludedPoints,
    },
    burst_diagnostics: detectBurstRelease(times, release),
  };
}
