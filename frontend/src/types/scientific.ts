export type GeometryType = 'slab' | 'cylinder' | 'sphere';

export type ModelId = 'zero_order' | 'first_order' | 'higuchi' | 'korsmeyer_peppas';

export interface CurvePoint {
  t: number;
  y: number;
}

export interface KineticModelResult {
  id: ModelId;
  name: string;
  equation?: string;
  status: 'ok' | 'failed' | 'insufficient_points';
  error?: string;
  params?: Record<string, number>;
  mechanism?: string;
  r2?: number;
  adj_r2?: number;
  rmse?: number;
  rss?: number;
  residuals?: Array<number | null>;
  curve?: CurvePoint[];
  points_used?: number;
  points_excluded?: number;
}

export interface BurstDiagnostics {
  has_burst: boolean;
  early_window_days: number;
  early_release_pct: number;
  early_rate_pct_per_day: number;
  steady_rate_pct_per_day: number;
  burst_ratio: number;
  severity: 'low' | 'moderate' | 'high' | 'none';
  summary: string;
}

export interface KineticsFitResponse {
  geometry: GeometryType;
  m_inf: number;
  n_points: number;
  observed: Array<{ time_days: number; release_pct: number }>;
  models: KineticModelResult[];
  best_model_id: ModelId | null;
  best_model_name: string | null;
  korsmeyer_peppas_window: {
    threshold_fraction: number;
    threshold_pct: number;
    included_count: number;
    excluded_count: number;
    included_points: Array<{ time_days: number; release_pct: number; fraction: number }>;
    excluded_points: Array<{ time_days: number; release_pct: number; fraction: number }>;
  };
  burst_diagnostics: BurstDiagnostics;
  selected_columns?: { time: string; release: string };
}

export interface FormulationInput {
  nr_latex_phr: number;
  nanolignin_phr: number;
  mos2_nanosheets_phr: number;
  tannic_acid_phr: number;
  binary_accelerator_phr: number;
}

export interface TargetPrediction {
  value: number;
  std: number;
  baseline: number;
}

export interface OodFlag {
  feature: string;
  value: number;
  min: number;
  max: number;
}

export interface NanocompositePredictResponse {
  predictions: {
    tensile_strength_mpa: TargetPrediction;
    modulus_300_mpa: TargetPrediction;
    elongation_break_pct: TargetPrediction;
    cure_time_t90_min: TargetPrediction;
    antimicrobial_index: TargetPrediction;
  };
  neat_baseline: Record<string, number>;
  ood_warning: boolean;
  ood_flags: OodFlag[];
  model_info: {
    algorithm: string;
    n_samples: number;
    source_label: string;
    is_demo: boolean;
    badge: string;
  };
  feature_bounds: Record<string, [number, number]>;
}

export interface VerifiedPublication {
  openalex_id: string;
  doi: string;
  title: string;
  year: number;
  journal: string;
  volume?: string | null;
  issue?: string | null;
  pages?: string | null;
  cited_by_count: number;
  is_oa?: boolean;
  authors: string[];
  verification_status: string;
}

export interface VerifiedChemical {
  cid: number;
  display_name: string;
  pubchem_title: string;
  molecular_formula: string;
  molecular_weight: string;
  canonical_smiles: string;
  inchikey: string;
  iupac_name: string;
  pubchem_url: string;
  research_role: string;
  verification_status: string;
}

export interface VerifiedReferencesData {
  metadata: {
    generated_at: string;
    sources: string[];
    note: string;
  };
  researcher: {
    openalex_id: string;
    display_name: string;
    orcid: string;
    works_count: number;
    cited_by_count: number;
    institution: string;
    institution_ror: string;
    verification_status: string;
  };
  publications: VerifiedPublication[];
  chemicals: VerifiedChemical[];
}

export interface BackendConnectionConfig {
  url: string;
  apiKey: string;
}

export type EngineMode = 'checking' | 'connected' | 'browser';
