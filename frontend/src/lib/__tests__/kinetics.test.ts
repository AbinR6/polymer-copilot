import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseScientificCsv } from '../csvParser';
import { classifyTransportMechanism, fitKineticsBrowser } from '../kineticsFallback';

const DEMO_CSV_PATH = resolve(__dirname, '../../../public/samples/cu_iud_plga_release_demo.csv');

describe('Browser kinetics fallback parity with SciPy', () => {
  const csvText = readFileSync(DEMO_CSV_PATH, 'utf-8');
  const parsed = parseScientificCsv(csvText);
  const times = parsed.rows.map((r) => r.time_days);
  const uncoated = parsed.rows.map((r) => r.uncoated_pct);
  const plgaCoated = parsed.rows.map((r) => r.plga_coated_pct);

  it('matches SciPy outputs on PLGA-coated CuT380 within dR2 <= 0.005 and dn <= 0.02', () => {
    const res = fitKineticsBrowser(times, plgaCoated, 'slab');

    // SciPy reference values observed from backend/app/kinetics.py:
    // First-Order: R2=0.996345, Qinf=98.1994, k1=0.021224
    // Korsmeyer-Peppas: R2=0.999795, n=0.6956, k=0.042173, included=13, excluded=6
    const fo = res.models.find((m) => m.id === 'first_order');
    const kp = res.models.find((m) => m.id === 'korsmeyer_peppas');
    const higuchi = res.models.find((m) => m.id === 'higuchi');

    expect(fo?.status).toBe('ok');
    expect(Math.abs((fo?.r2 ?? 0) - 0.996345)).toBeLessThanOrEqual(0.005);

    expect(higuchi?.status).toBe('ok');
    expect(Math.abs((higuchi?.r2 ?? 0) - 0.977442)).toBeLessThanOrEqual(0.005);

    expect(kp?.status).toBe('ok');
    expect(res.korsmeyer_peppas_window.included_count).toBe(13);
    expect(res.korsmeyer_peppas_window.excluded_count).toBe(6);
    expect(Math.abs((kp?.r2 ?? 0) - 0.999795)).toBeLessThanOrEqual(0.005);
    expect(Math.abs((kp?.params?.n ?? 0) - 0.6956)).toBeLessThanOrEqual(0.02);
    expect(kp?.mechanism).toBe('Anomalous (non-Fickian) transport');
  });

  it('matches SciPy outputs on Uncoated CuT380 burst release within dR2 <= 0.005 and dn <= 0.02', () => {
    const res = fitKineticsBrowser(times, uncoated, 'slab');

    // SciPy reference values:
    // First-Order: R2=0.906184
    // Korsmeyer-Peppas: R2=0.992069, n=0.3667
    const fo = res.models.find((m) => m.id === 'first_order');
    const kp = res.models.find((m) => m.id === 'korsmeyer_peppas');

    expect(res.burst_diagnostics.has_burst).toBe(true);
    expect(res.burst_diagnostics.severity).toBe('high');
    expect(Math.abs((fo?.r2 ?? 0) - 0.906184)).toBeLessThanOrEqual(0.005);
    expect(Math.abs((kp?.r2 ?? 0) - 0.992069)).toBeLessThanOrEqual(0.005);
    expect(Math.abs((kp?.params?.n ?? 0) - 0.3667)).toBeLessThanOrEqual(0.02);
    expect(kp?.mechanism).toBe('Fickian diffusion (Case I)');
  });

  it('classifies transport mechanisms cleanly across geometries', () => {
    expect(classifyTransportMechanism(0.47, 'slab')).toBe('Fickian diffusion (Case I)');
    expect(classifyTransportMechanism(0.47, 'cylinder')).toBe('Anomalous (non-Fickian) transport');
    expect(classifyTransportMechanism(0.47, 'sphere')).toBe('Anomalous (non-Fickian) transport');
  });
});
