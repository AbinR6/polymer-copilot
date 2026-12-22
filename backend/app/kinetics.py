"""Controlled-release pharmacokinetic & polymer dissolution model fitting."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal
import math
import numpy as np
from scipy.optimize import curve_fit

GeometryType = Literal["slab", "cylinder", "sphere"]

GEOMETRY_THRESHOLDS: dict[GeometryType, tuple[float, float]] = {
    "slab": (0.50, 1.00),
    "cylinder": (0.45, 0.89),
    "sphere": (0.43, 0.85),
}


def classify_transport_mechanism(n: float | None, geometry: GeometryType) -> str:
    """Classify Korsmeyer-Peppas transport mechanism from exponent n and geometry."""
    if n is None or not math.isfinite(n):
        return "Undetermined (insufficient data)"
    fickian_limit, case_ii_limit = GEOMETRY_THRESHOLDS[geometry]
    if n <= fickian_limit + 1e-6:
        return "Fickian diffusion (Case I)"
    if n < case_ii_limit - 1e-6:
        return "Anomalous (non-Fickian) transport"
    if n <= case_ii_limit + 0.08:
        return "Case II (zero-order relaxational) transport"
    return "Super Case II transport"


def _compute_metrics(y_true: np.ndarray, y_pred: np.ndarray, n_params: int) -> dict[str, float]:
    residuals = y_true - y_pred
    rss = float(np.sum(residuals ** 2))
    tss = float(np.sum((y_true - np.mean(y_true)) ** 2))
    r2 = 1.0 - (rss / tss) if tss > 1e-12 else (1.0 if rss < 1e-12 else 0.0)
    n_obs = len(y_true)
    if n_obs > n_params + 1 and tss > 1e-12:
        adj_r2 = 1.0 - (1.0 - r2) * (n_obs - 1) / (n_obs - n_params - 1)
    else:
        adj_r2 = r2
    rmse = float(np.sqrt(rss / max(n_obs, 1)))
    return {
        "r2": round(float(r2), 6),
        "adj_r2": round(float(adj_r2), 6),
        "rmse": round(rmse, 6),
        "rss": round(rss, 6),
    }


def _zero_order(t: np.ndarray, k0: float) -> np.ndarray:
    return k0 * t


def _first_order(t: np.ndarray, q_inf: float, k1: float) -> np.ndarray:
    return q_inf * (1.0 - np.exp(-k1 * t))


def _higuchi(t: np.ndarray, k_h: float) -> np.ndarray:
    return k_h * np.sqrt(np.maximum(t, 0.0))


def _korsmeyer_peppas(t: np.ndarray, k_kp: float, n: float) -> np.ndarray:
    return k_kp * np.power(np.maximum(t, 1e-9), n)


@dataclass
class ReleasePoint:
    time_days: float
    release_pct: float


def detect_burst_release(times: np.ndarray, release_pct: np.ndarray) -> dict:
    """Detect burst release by comparing initial window release rate to steady-state rate."""
    if len(times) < 3:
        return {
            "has_burst": False,
            "early_window_days": float(times[-1]) if len(times) else 0.0,
            "early_release_pct": float(release_pct[-1]) if len(release_pct) else 0.0,
            "early_rate_pct_per_day": 0.0,
            "steady_rate_pct_per_day": 0.0,
            "burst_ratio": 1.0,
            "severity": "none",
            "summary": "Insufficient points for burst diagnostics.",
        }

    max_t = float(times[-1])
    early_cutoff = min(3.0, max(1.0, max_t * 0.12))
    early_mask = times <= early_cutoff
    if not np.any(early_mask):
        early_mask[0] = True
    early_idx = int(np.where(early_mask)[0][-1])
    if early_idx == len(times) - 1 and len(times) >= 3:
        early_idx = max(0, len(times) // 3 - 1)

    t_early = max(float(times[early_idx]), 1e-6)
    q_early = float(release_pct[early_idx])
    early_rate = q_early / t_early

    dt_steady = max(float(times[-1] - times[early_idx]), 1e-6)
    dq_steady = max(float(release_pct[-1] - release_pct[early_idx]), 0.0)
    steady_rate = dq_steady / dt_steady

    ratio = early_rate / max(steady_rate, 1e-6)
    has_burst = bool((q_early >= 20.0 and ratio >= 2.2) or ratio >= 4.0)
    if ratio >= 5.0 or (q_early >= 28.0 and ratio >= 2.5):
        severity = "high"
    elif has_burst:
        severity = "moderate"
    else:
        severity = "low"

    summary = (
        f"{q_early:.1f}% released by day {t_early:g} ({early_rate:.2f}%/day vs "
        f"{steady_rate:.2f}%/day steady rate; ratio {ratio:.1f}x)."
    )
    return {
        "has_burst": has_burst,
        "early_window_days": round(t_early, 4),
        "early_release_pct": round(q_early, 4),
        "early_rate_pct_per_day": round(early_rate, 4),
        "steady_rate_pct_per_day": round(steady_rate, 4),
        "burst_ratio": round(ratio, 3),
        "severity": severity,
        "summary": summary,
    }


def fit_kinetics(
    times_in: list[float],
    release_pct_in: list[float],
    geometry: GeometryType = "slab",
    m_inf: float = 100.0,
) -> dict:
    """Fit Zero-Order, First-Order, Higuchi, and Korsmeyer-Peppas models."""
    if len(times_in) != len(release_pct_in):
        raise ValueError("Time and release arrays must have identical lengths.")
    if len(times_in) < 3:
        raise ValueError("At least 3 valid data points are required for kinetic model fitting.")
    if m_inf <= 0:
        raise ValueError("m_inf must be positive.")

    pairs = sorted(zip(times_in, release_pct_in), key=lambda p: p[0])
    times = np.array([float(p[0]) for p in pairs], dtype=float)
    release = np.array([float(p[1]) for p in pairs], dtype=float)

    if np.any(~np.isfinite(times)) or np.any(~np.isfinite(release)):
        raise ValueError("Time and release values must be finite numbers.")
    if np.any(times < 0):
        raise ValueError("Time values must be non-negative.")
    if np.any(release < 0) or np.any(release > 120):
        raise ValueError("Cumulative release percentage must be between 0 and 120.")

    max_t = float(np.max(times))
    grid_t = np.linspace(0.0, max_t, 120) if max_t > 0 else np.linspace(0.0, 1.0, 60)

    models: list[dict] = []

    # 1. Zero-Order: Q(t) = k0 * t
    try:
        popt, _ = curve_fit(
            _zero_order,
            times,
            release,
            p0=[max(float(release[-1]) / max(max_t, 1e-6), 0.1)],
            bounds=([0.0], [500.0]),
            maxfev=8000,
        )
        k0 = float(popt[0])
        y_hat = _zero_order(times, k0)
        metrics = _compute_metrics(release, y_hat, 1)
        models.append({
            "id": "zero_order",
            "name": "Zero-Order",
            "equation": "Q(t) = k₀ · t",
            "status": "ok",
            "params": {"k0": round(k0, 6)},
            **metrics,
            "residuals": [round(float(r), 4) for r in (release - y_hat)],
            "curve": [{"t": round(float(t), 4), "y": round(float(y), 4)} for t, y in zip(grid_t, _zero_order(grid_t, k0))],
            "points_used": len(times),
            "points_excluded": 0,
        })
    except Exception as exc:
        models.append({"id": "zero_order", "name": "Zero-Order", "status": "failed", "error": str(exc)})

    # 2. First-Order: Q(t) = Qinf * (1 - exp(-k1 * t))
    try:
        max_y = max(float(np.max(release)), 1.0)
        popt, _ = curve_fit(
            _first_order,
            times,
            release,
            p0=[max(max_y, 90.0), 0.05],
            bounds=([max(max_y * 0.5, 1.0), 1e-6], [150.0, 25.0]),
            maxfev=12000,
        )
        q_inf, k1 = float(popt[0]), float(popt[1])
        y_hat = _first_order(times, q_inf, k1)
        metrics = _compute_metrics(release, y_hat, 2)
        models.append({
            "id": "first_order",
            "name": "First-Order",
            "equation": "Q(t) = Q∞ · (1 − e^(−k₁·t))",
            "status": "ok",
            "params": {"Qinf": round(q_inf, 4), "k1": round(k1, 6)},
            **metrics,
            "residuals": [round(float(r), 4) for r in (release - y_hat)],
            "curve": [{"t": round(float(t), 4), "y": round(float(y), 4)} for t, y in zip(grid_t, _first_order(grid_t, q_inf, k1))],
            "points_used": len(times),
            "points_excluded": 0,
        })
    except Exception as exc:
        models.append({"id": "first_order", "name": "First-Order", "status": "failed", "error": str(exc)})

    # 3. Higuchi: Q(t) = kH * sqrt(t)
    try:
        popt, _ = curve_fit(
            _higuchi,
            times,
            release,
            p0=[max(float(release[-1]) / math.sqrt(max(max_t, 1e-6)), 0.5)],
            bounds=([0.0], [1000.0]),
            maxfev=8000,
        )
        k_h = float(popt[0])
        y_hat = _higuchi(times, k_h)
        metrics = _compute_metrics(release, y_hat, 1)
        models.append({
            "id": "higuchi",
            "name": "Higuchi",
            "equation": "Q(t) = k_H · √t",
            "status": "ok",
            "params": {"kH": round(k_h, 6)},
            **metrics,
            "residuals": [round(float(r), 4) for r in (release - y_hat)],
            "curve": [{"t": round(float(t), 4), "y": round(float(y), 4)} for t, y in zip(grid_t, _higuchi(grid_t, k_h))],
            "points_used": len(times),
            "points_excluded": 0,
        })
    except Exception as exc:
        models.append({"id": "higuchi", "name": "Higuchi", "status": "failed", "error": str(exc)})

    # 4. Korsmeyer-Peppas: Mt/Minf = k * t^n strictly restricted to Mt/Minf <= 0.60
    fractions = release / m_inf
    kp_included_mask = (fractions <= 0.60 + 1e-9) & (times > 0) & (fractions > 0)
    kp_excluded_mask = fractions > 0.60 + 1e-9

    kp_included_points = [
        {"time_days": float(t), "release_pct": float(r), "fraction": round(float(f), 4)}
        for t, r, f, inc in zip(times, release, fractions, kp_included_mask)
        if inc
    ]
    kp_excluded_points = [
        {"time_days": float(t), "release_pct": float(r), "fraction": round(float(f), 4)}
        for t, r, f, exc in zip(times, release, fractions, kp_excluded_mask)
        if exc
    ]

    if int(np.sum(kp_included_mask)) >= 2:
        t_kp = times[kp_included_mask]
        f_kp = fractions[kp_included_mask]
        try:
            # Initial guess via log-log linear regression
            log_t = np.log(t_kp)
            log_f = np.log(f_kp)
            if len(t_kp) >= 2 and np.ptp(log_t) > 1e-9:
                slope, intercept = np.polyfit(log_t, log_f, 1)
                n_init = float(np.clip(slope, 0.05, 1.8))
                k_init = float(np.clip(math.exp(intercept), 1e-5, 2.0))
            else:
                n_init, k_init = 0.5, 0.1

            popt, _ = curve_fit(
                _korsmeyer_peppas,
                t_kp,
                f_kp,
                p0=[k_init, n_init],
                bounds=([1e-6, 0.01], [5.0, 2.5]),
                maxfev=12000,
            )
            k_kp, n_exp = float(popt[0]), float(popt[1])
            f_hat = _korsmeyer_peppas(t_kp, k_kp, n_exp)
            # Metrics evaluated in % release scale over the valid <= 60% regime
            y_kp_pct = f_kp * m_inf
            y_hat_pct = f_hat * m_inf
            metrics = _compute_metrics(y_kp_pct, y_hat_pct, 2)
            mech = classify_transport_mechanism(n_exp, geometry)

            # Plot curve up to max_t (clipped cleanly at 110% for display)
            curve_y = np.minimum(_korsmeyer_peppas(grid_t, k_kp, n_exp) * m_inf, 110.0)
            # Residual array aligned to all observed times (None for excluded points)
            residuals_all: list[float | None] = []
            for t_val, r_val, inc in zip(times, release, kp_included_mask):
                if inc:
                    pred_pct = float(_korsmeyer_peppas(np.array([t_val]), k_kp, n_exp)[0] * m_inf)
                    residuals_all.append(round(float(r_val - pred_pct), 4))
                else:
                    residuals_all.append(None)

            models.append({
                "id": "korsmeyer_peppas",
                "name": "Korsmeyer-Peppas",
                "equation": "Mt/M∞ = k · tⁿ (Mt/M∞ ≤ 0.60)",
                "status": "ok",
                "params": {"k": round(k_kp, 6), "n": round(n_exp, 4)},
                "mechanism": mech,
                **metrics,
                "residuals": residuals_all,
                "curve": [{"t": round(float(t), 4), "y": round(float(y), 4)} for t, y in zip(grid_t, curve_y)],
                "points_used": int(np.sum(kp_included_mask)),
                "points_excluded": int(np.sum(kp_excluded_mask)),
            })
        except Exception as exc:
            models.append({
                "id": "korsmeyer_peppas",
                "name": "Korsmeyer-Peppas",
                "status": "failed",
                "error": str(exc),
                "points_used": int(np.sum(kp_included_mask)),
                "points_excluded": int(np.sum(kp_excluded_mask)),
            })
    else:
        models.append({
            "id": "korsmeyer_peppas",
            "name": "Korsmeyer-Peppas",
            "equation": "Mt/M∞ = k · tⁿ (Mt/M∞ ≤ 0.60)",
            "status": "insufficient_points",
            "error": "Fewer than 2 positive-time points satisfy Mt/M∞ ≤ 0.60.",
            "points_used": int(np.sum(kp_included_mask)),
            "points_excluded": int(np.sum(kp_excluded_mask)),
        })

    # Rank full-curve models + KP by R2 (preferring highest R2 among valid fits)
    valid_models = [m for m in models if m.get("status") == "ok"]
    best_model = max(valid_models, key=lambda m: (m["r2"], -m["rmse"])) if valid_models else None

    return {
        "geometry": geometry,
        "m_inf": m_inf,
        "n_points": len(times),
        "observed": [{"time_days": float(t), "release_pct": float(r)} for t, r in zip(times, release)],
        "models": models,
        "best_model_id": best_model["id"] if best_model else None,
        "best_model_name": best_model["name"] if best_model else None,
        "korsmeyer_peppas_window": {
            "threshold_fraction": 0.60,
            "threshold_pct": round(0.60 * m_inf, 2),
            "included_count": len(kp_included_points),
            "excluded_count": len(kp_excluded_points),
            "included_points": kp_included_points,
            "excluded_points": kp_excluded_points,
        },
        "burst_diagnostics": detect_burst_release(times, release),
    }
