"""Automated backend tests for Polymer & Controlled-Release Formulation Co-Pilot."""

from pathlib import Path
from fastapi.testclient import TestClient
import pytest

from app.kinetics import classify_transport_mechanism, fit_kinetics
from app.main import app

client = TestClient(app)
SAMPLES_DIR = Path(__file__).resolve().parents[2] / "data" / "samples"


def test_health_endpoint() -> None:
    resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["active_datasets"] == 2
    assert "scipy_version" in data


def test_csv_kinetics_fit_and_kp_truncation() -> None:
    csv_path = SAMPLES_DIR / "cu_iud_plga_release_demo.csv"
    with csv_path.open("rb") as fh:
        resp = client.post(
            "/api/kinetics/fit",
            files={"file": ("cu_iud_plga_release_demo.csv", fh, "text/csv")},
            data={"geometry": "slab", "series_column": "plga_coated_pct"},
        )
    assert resp.status_code == 200
    data = resp.json()
    assert data["selected_columns"]["release"] == "plga_coated_pct"
    assert len(data["models"]) == 4

    kp_window = data["korsmeyer_peppas_window"]
    # In demo CSV, plga_coated_pct <= 60% from 0.25d to 42d (13 points), >60% from 49d to 90d (6 points)
    assert kp_window["included_count"] == 13
    assert kp_window["excluded_count"] == 6
    assert all(pt["release_pct"] <= 60.0 for pt in kp_window["included_points"])
    assert all(pt["release_pct"] > 60.0 for pt in kp_window["excluded_points"])

    kp_model = next(m for m in data["models"] if m["id"] == "korsmeyer_peppas")
    assert kp_model["status"] == "ok"
    assert kp_model["points_used"] == 13
    assert kp_model["points_excluded"] == 6
    assert kp_model["r2"] > 0.99


def test_kp_truncation_recovers_true_exponent_despite_late_saturation() -> None:
    # True Fickian diffusion Mt/Minf = 0.12 * t^0.42 up to 60%, then saturates flat after 60%
    times = [0.5, 1.0, 2.0, 4.0, 8.0, 12.0, 20.0, 30.0, 45.0, 60.0, 90.0]
    releases = [round(min(0.12 * (t ** 0.42) * 100.0, 82.0), 2) for t in times]
    # Ensure points > 60 are saturated flat (not following t^0.42)
    releases[-3:] = [78.0, 79.5, 80.0]
    res = fit_kinetics(times, releases, geometry="slab")
    kp = next(m for m in res["models"] if m["id"] == "korsmeyer_peppas")
    assert kp["status"] == "ok"
    assert abs(kp["params"]["n"] - 0.42) < 0.02


def test_geometry_dependent_mechanism_classification() -> None:
    # n = 0.47 is Fickian for slab (<=0.50), Anomalous for cylinder (>0.45) and sphere (>0.43)
    assert classify_transport_mechanism(0.47, "slab") == "Fickian diffusion (Case I)"
    assert classify_transport_mechanism(0.47, "cylinder") == "Anomalous (non-Fickian) transport"
    assert classify_transport_mechanism(0.47, "sphere") == "Anomalous (non-Fickian) transport"
    assert classify_transport_mechanism(0.90, "cylinder") == "Case II (zero-order relaxational) transport"


def test_malformed_csv_rejected() -> None:
    bad_csv = b"time_days,release_pct\n1.0,not_a_number\n2.0,15.0\n3.0,25.0\n"
    resp = client.post(
        "/api/kinetics/fit",
        files={"file": ("bad.csv", bad_csv, "text/csv")},
        data={"geometry": "slab"},
    )
    assert resp.status_code == 422

    single_col_csv = b"only_one_column\n1\n2\n3\n"
    resp2 = client.post(
        "/api/kinetics/fit",
        files={"file": ("single.csv", single_col_csv, "text/csv")},
        data={"geometry": "slab"},
    )
    assert resp2.status_code == 422


def test_nanocomposite_predict_and_ood_warning() -> None:
    in_range = {
        "nr_latex_phr": 100.0,
        "nanolignin_phr": 4.0,
        "mos2_nanosheets_phr": 1.5,
        "tannic_acid_phr": 1.5,
        "binary_accelerator_phr": 1.5,
    }
    resp = client.post("/api/nanocomposite/predict", json=in_range)
    assert resp.status_code == 200
    data = resp.json()
    assert data["ood_warning"] is False
    assert data["model_info"]["is_demo"] is True
    assert data["predictions"]["tensile_strength_mpa"]["value"] > 20.0
    assert data["predictions"]["tensile_strength_mpa"]["std"] >= 0.0

    out_of_range = {**in_range, "nanolignin_phr": 20.0}
    resp_ood = client.post("/api/nanocomposite/predict", json=out_of_range)
    assert resp_ood.status_code == 200
    ood_data = resp_ood.json()
    assert ood_data["ood_warning"] is True
    assert any(f["feature"] == "nanolignin_phr" for f in ood_data["ood_flags"])


def test_api_key_guard_when_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POLYMER_COPILOT_API_KEY", "test-secret-token")
    resp_unauth = client.post(
        "/api/nanocomposite/predict",
        json={"nr_latex_phr": 100, "nanolignin_phr": 3, "mos2_nanosheets_phr": 1, "tannic_acid_phr": 1, "binary_accelerator_phr": 1.5},
    )
    assert resp_unauth.status_code == 401

    resp_auth = client.post(
        "/api/nanocomposite/predict",
        headers={"X-API-Key": "test-secret-token"},
        json={"nr_latex_phr": 100, "nanolignin_phr": 3, "mos2_nanosheets_phr": 1, "tannic_acid_phr": 1, "binary_accelerator_phr": 1.5},
    )
    assert resp_auth.status_code == 200


def test_cors_and_private_network_access_preflight() -> None:
    trusted = client.options(
        "/api/kinetics/fit",
        headers={
            "Origin": "https://abinr6.github.io",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-api-key",
            "Access-Control-Request-Private-Network": "true",
        },
    )
    assert trusted.status_code == 200
    assert trusted.headers.get("access-control-allow-origin") == "https://abinr6.github.io"
    assert trusted.headers.get("access-control-allow-private-network") == "true"
    allowed_headers = (trusted.headers.get("access-control-allow-headers") or "").lower()
    assert "content-type" in allowed_headers
    assert "x-api-key" in allowed_headers

    untrusted = client.options(
        "/api/kinetics/fit",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-api-key",
            "Access-Control-Request-Private-Network": "true",
        },
    )
    assert "access-control-allow-origin" not in untrusted.headers
    assert "access-control-allow-private-network" not in untrusted.headers
