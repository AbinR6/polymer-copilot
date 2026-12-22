"""Lightweight surrogate ML predictor for Natural Rubber nanocomposites."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import threading
import numpy as np
import pandas as pd
from sklearn.gaussian_process import GaussianProcessRegressor
from sklearn.gaussian_process.kernels import ConstantKernel, Matern, WhiteKernel
from sklearn.preprocessing import StandardScaler

FEATURE_COLS = [
    "nr_latex_phr",
    "nanolignin_phr",
    "mos2_nanosheets_phr",
    "tannic_acid_phr",
    "binary_accelerator_phr",
]

TARGET_COLS = [
    "tensile_strength_mpa",
    "modulus_300_mpa",
    "elongation_break_pct",
    "cure_time_t90_min",
    "antimicrobial_index",
]

DEFAULT_DEMO_CSV = Path(__file__).resolve().parents[2] / "data" / "samples" / "nr_nanocomposite_demo.csv"


@dataclass
class SurrogateState:
    active_cols: list[str]
    scaler: StandardScaler
    models: dict[str, GaussianProcessRegressor]
    feature_bounds: dict[str, tuple[float, float]]
    neat_baseline: dict[str, float]
    n_samples: int
    source_label: str
    is_demo: bool


class NanocompositeSurrogate:
    """Thread-safe Gaussian Process surrogate trained on formulation CSVs."""

    def __init__(self, csv_path: Path | None = None) -> None:
        self._lock = threading.Lock()
        self._state: SurrogateState | None = None
        target = csv_path or DEFAULT_DEMO_CSV
        df = pd.read_csv(target, comment="#")
        self.train_from_dataframe(
            df,
            source_label="Illustrative Baseline Dataset (demo CSV)",
            is_demo=True,
        )

    def train_from_dataframe(
        self,
        df: pd.DataFrame,
        source_label: str = "Uploaded Experimental CSV",
        is_demo: bool = False,
    ) -> dict:
        missing = [c for c in FEATURE_COLS + TARGET_COLS if c not in df.columns]
        if missing:
            raise ValueError(f"CSV is missing required columns: {', '.join(missing)}")

        clean = df[FEATURE_COLS + TARGET_COLS].dropna()
        if len(clean) < 5:
            raise ValueError("At least 5 complete numeric rows are required to fit the surrogate model.")
        if len(clean) > 2000:
            raise ValueError("CSV exceeds maximum supported row count (2000 rows).")

        x_full = clean[FEATURE_COLS].to_numpy(dtype=float)
        if not np.all(np.isfinite(x_full)):
            raise ValueError("Feature columns must contain finite numeric values.")

        # Drop zero-variance constant columns (e.g., fixed nr_latex_phr = 100) from GP features
        col_stds = np.std(x_full, axis=0)
        active_cols = [col for col, s in zip(FEATURE_COLS, col_stds) if float(s) > 1e-9]
        if not active_cols:
            active_cols = list(FEATURE_COLS)

        x_raw = clean[active_cols].to_numpy(dtype=float)
        scaler = StandardScaler()
        x_scaled = scaler.fit_transform(x_raw)

        models: dict[str, GaussianProcessRegressor] = {}
        for target in TARGET_COLS:
            y = clean[target].to_numpy(dtype=float)
            if not np.all(np.isfinite(y)):
                raise ValueError(f"Target column '{target}' contains non-finite values.")
            y_scale = max(float(np.std(y)), 1e-3)
            kernel = ConstantKernel(y_scale ** 2, (1e-3, 1e6)) * Matern(
                length_scale=np.ones(len(active_cols)),
                length_scale_bounds=(0.1, 150.0),
                nu=2.5,
            ) + WhiteKernel(noise_level=max((0.03 * y_scale) ** 2, 1e-6), noise_level_bounds=(1e-8, 1e2))
            gp = GaussianProcessRegressor(
                kernel=kernel,
                n_restarts_optimizer=2,
                normalize_y=True,
                random_state=42,
            )
            gp.fit(x_scaled, y)
            models[target] = gp

        bounds = {
            col: (round(float(clean[col].min()), 4), round(float(clean[col].max()), 4))
            for col in FEATURE_COLS
        }

        # Identify neat NR baseline row (lowest total filler)
        filler_sum = (
            clean["nanolignin_phr"]
            + clean["mos2_nanosheets_phr"]
            + clean["tannic_acid_phr"]
        )
        neat_row = clean.loc[filler_sum.idxmin()]
        neat_baseline = {col: round(float(neat_row[col]), 4) for col in TARGET_COLS}

        state = SurrogateState(
            active_cols=active_cols,
            scaler=scaler,
            models=models,
            feature_bounds=bounds,
            neat_baseline=neat_baseline,
            n_samples=len(clean),
            source_label=source_label,
            is_demo=is_demo,
        )
        with self._lock:
            self._state = state

        return {
            "n_samples": state.n_samples,
            "source_label": state.source_label,
            "is_demo": state.is_demo,
            "feature_bounds": state.feature_bounds,
            "neat_baseline": state.neat_baseline,
        }

    def predict(self, features: dict[str, float]) -> dict:
        with self._lock:
            state = self._state
        if state is None:
            raise RuntimeError("Surrogate model has not been initialized.")

        x_vec = np.array([[float(features[c]) for c in state.active_cols]], dtype=float)
        x_scaled = state.scaler.transform(x_vec)

        predictions: dict[str, dict[str, float]] = {}
        for target, gp in state.models.items():
            mean, std = gp.predict(x_scaled, return_std=True)
            val = float(mean[0])
            unc = float(std[0])
            if target == "antimicrobial_index":
                val = float(np.clip(val, 0.0, 1.0))
            elif target in {"tensile_strength_mpa", "modulus_300_mpa", "elongation_break_pct", "cure_time_t90_min"}:
                val = max(val, 0.0)
            predictions[target] = {
                "value": round(val, 3),
                "std": round(unc, 3),
                "baseline": state.neat_baseline[target],
            }

        ood_flags: list[dict] = []
        for col in FEATURE_COLS:
            lo, hi = state.feature_bounds[col]
            v = float(features[col])
            if v < lo - 1e-6 or v > hi + 1e-6:
                ood_flags.append({
                    "feature": col,
                    "value": v,
                    "min": lo,
                    "max": hi,
                })

        return {
            "predictions": predictions,
            "neat_baseline": state.neat_baseline,
            "ood_warning": len(ood_flags) > 0,
            "ood_flags": ood_flags,
            "model_info": {
                "algorithm": "Gaussian Process Regressor (Matérn 5/2)",
                "n_samples": state.n_samples,
                "source_label": state.source_label,
                "is_demo": state.is_demo,
                "badge": (
                    f"Model trained on demo data (N={state.n_samples}) — replace with lab CSV for calibration"
                    if state.is_demo
                    else f"Model calibrated on {state.source_label} (N={state.n_samples})"
                ),
            },
            "feature_bounds": state.feature_bounds,
        }

    def info(self) -> dict:
        with self._lock:
            state = self._state
        if state is None:
            return {"initialized": False}
        return {
            "initialized": True,
            "n_samples": state.n_samples,
            "source_label": state.source_label,
            "is_demo": state.is_demo,
            "feature_bounds": state.feature_bounds,
        }
