import type { FormulationInput, NanocompositePredictResponse } from '../types/scientific';

const FEATURE_COLS = [
  'nr_latex_phr',
  'nanolignin_phr',
  'mos2_nanosheets_phr',
  'tannic_acid_phr',
  'binary_accelerator_phr',
] as const;

const TARGET_COLS = [
  'tensile_strength_mpa',
  'modulus_300_mpa',
  'elongation_break_pct',
  'cure_time_t90_min',
  'antimicrobial_index',
] as const;

function invertMatrix(mat: number[][]): number[][] {
  const n = mat.length;
  const aug = mat.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(aug[r][i]) > Math.abs(aug[pivot][i])) pivot = r;
    }
    [aug[i], aug[pivot]] = [aug[pivot], aug[i]];
    const diag = aug[i][i] || 1e-9;
    for (let j = 0; j < 2 * n; j++) aug[i][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const factor = aug[r][i];
      for (let j = 0; j < 2 * n; j++) {
        aug[r][j] -= factor * aug[i][j];
      }
    }
  }
  return aug.map((row) => row.slice(n));
}

function rbfKernel(a: number[], b: number[], lengthScale = 1.6): number {
  let sq = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sq += d * d;
  }
  return Math.exp(-sq / (2 * lengthScale * lengthScale));
}

export class BrowserNanocompositeSurrogate {
  private activeCols: Array<(typeof FEATURE_COLS)[number]> = [];
  private means: number[] = [];
  private stds: number[] = [];
  private xScaled: number[][] = [];
  private kInv: number[][] = [];
  private targetModels: Record<string, { meanY: number; stdY: number; alpha: number[] }> = {};
  private bounds: Record<string, [number, number]> = {};
  private neatBaseline: Record<string, number> = {};
  private nSamples = 0;
  private sourceLabel = 'Illustrative Baseline Dataset (Browser GP)';
  private isDemo = true;

  constructor(rows: Array<Record<string, number>>, sourceLabel?: string, isDemo = true) {
    this.fit(rows, sourceLabel ?? this.sourceLabel, isDemo);
  }

  fit(rows: Array<Record<string, number>>, sourceLabel = 'Uploaded Experimental CSV', isDemo = false): void {
    if (rows.length < 5) {
      throw new Error('At least 5 rows are required to fit the browser surrogate.');
    }
    for (const col of [...FEATURE_COLS, ...TARGET_COLS]) {
      if (!(col in rows[0])) {
        throw new Error(`CSV is missing required column: ${col}`);
      }
    }

    this.nSamples = rows.length;
    this.sourceLabel = sourceLabel;
    this.isDemo = isDemo;

    for (const col of FEATURE_COLS) {
      const vals = rows.map((r) => r[col]);
      this.bounds[col] = [Math.min(...vals), Math.max(...vals)];
    }

    // Drop zero-variance constant columns (e.g., fixed nr_latex_phr = 100)
    const variedCols = FEATURE_COLS.filter((col) => {
      const vals = rows.map((r) => r[col]);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
      return Math.sqrt(variance) > 1e-9;
    });
    this.activeCols = variedCols.length > 0 ? variedCols : [...FEATURE_COLS];

    const xRaw = rows.map((r) => this.activeCols.map((c) => r[c]));
    this.means = this.activeCols.map((_, j) => xRaw.reduce((acc, row) => acc + row[j], 0) / xRaw.length);
    this.stds = this.activeCols.map((_, j) => {
      const m = this.means[j];
      const v = xRaw.reduce((acc, row) => acc + (row[j] - m) ** 2, 0) / xRaw.length;
      return Math.max(Math.sqrt(v), 1e-4);
    });

    this.xScaled = xRaw.map((row) => row.map((v, j) => (v - this.means[j]) / this.stds[j]));

    // Neat baseline (minimum filler sum)
    let bestNeatIdx = 0;
    let bestFiller = Infinity;
    rows.forEach((r, idx) => {
      const filler = r.nanolignin_phr + r.mos2_nanosheets_phr + r.tannic_acid_phr;
      if (filler < bestFiller) {
        bestFiller = filler;
        bestNeatIdx = idx;
      }
    });
    for (const t of TARGET_COLS) {
      this.neatBaseline[t] = Number(rows[bestNeatIdx][t].toFixed(4));
    }

    const n = this.xScaled.length;
    const K = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => rbfKernel(this.xScaled[i], this.xScaled[j]) + (i === j ? 0.04 : 0))
    );
    this.kInv = invertMatrix(K);

    this.targetModels = {};
    for (const target of TARGET_COLS) {
      const ys = rows.map((r) => r[target]);
      const meanY = ys.reduce((a, b) => a + b, 0) / n;
      const varY = ys.reduce((a, b) => a + (b - meanY) ** 2, 0) / n;
      const stdY = Math.max(Math.sqrt(varY), 1e-4);
      const yNorm = ys.map((y) => (y - meanY) / stdY);
      const alpha = this.kInv.map((row) => row.reduce((acc, kij, j) => acc + kij * yNorm[j], 0));
      this.targetModels[target] = { meanY, stdY, alpha };
    }
  }

  predict(input: FormulationInput): NanocompositePredictResponse {
    const xVec = this.activeCols.map((c, j) => (input[c] - this.means[j]) / this.stds[j]);
    const kStar = this.xScaled.map((xi) => rbfKernel(xVec, xi));

    // Posterior variance factor: 1 - k*^T K^-1 k*
    let quad = 0;
    for (let i = 0; i < kStar.length; i++) {
      let rowDot = 0;
      for (let j = 0; j < kStar.length; j++) {
        rowDot += this.kInv[i][j] * kStar[j];
      }
      quad += kStar[i] * rowDot;
    }
    const normVar = Math.max(0.02, 1.04 - quad);

    const predictions = {} as NanocompositePredictResponse['predictions'];
    for (const target of TARGET_COLS) {
      const m = this.targetModels[target];
      const yNormPred = kStar.reduce((acc, k, i) => acc + k * m.alpha[i], 0);
      let val = m.meanY + yNormPred * m.stdY;
      const unc = Math.sqrt(normVar) * m.stdY;
      if (target === 'antimicrobial_index') {
        val = Math.min(1.0, Math.max(0.0, val));
      } else {
        val = Math.max(0.0, val);
      }
      predictions[target] = {
        value: Number(val.toFixed(3)),
        std: Number(unc.toFixed(3)),
        baseline: this.neatBaseline[target],
      };
    }

    const oodFlags = FEATURE_COLS.flatMap((col) => {
      const [lo, hi] = this.bounds[col];
      const v = input[col];
      if (v < lo - 1e-6 || v > hi + 1e-6) {
        return [{ feature: col, value: v, min: lo, max: hi }];
      }
      return [];
    });

    return {
      predictions,
      neat_baseline: this.neatBaseline,
      ood_warning: oodFlags.length > 0,
      ood_flags: oodFlags,
      model_info: {
        algorithm: 'Browser RBF Gaussian Process Surrogate',
        n_samples: this.nSamples,
        source_label: this.sourceLabel,
        is_demo: this.isDemo,
        badge: this.isDemo
          ? `Model trained on demo data (N=${this.nSamples}) — Browser Mode`
          : `Model calibrated on ${this.sourceLabel} (N=${this.nSamples})`,
      },
      feature_bounds: this.bounds,
    };
  }
}
