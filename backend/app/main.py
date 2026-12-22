"""FastAPI entrypoint for Polymer & Controlled-Release Formulation Co-Pilot."""

from __future__ import annotations

from datetime import datetime, timezone
from io import StringIO
import json
import os
from pathlib import Path
import secrets
from typing import Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
import pandas as pd
from pydantic import BaseModel, Field
import scipy

from .kinetics import GeometryType, fit_kinetics
from .nanocomposite import NanocompositeSurrogate

ROOT_DIR = Path(__file__).resolve().parents[2]
REFERENCES_PATH = ROOT_DIR / "data" / "literature" / "verified_references.json"

DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "https://abinr6.github.io",
]


def _get_allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "").strip()
    if not raw:
        return DEFAULT_ORIGINS
    return [o.strip() for o in raw.split(",") if o.strip()]


def require_api_key(x_api_key: Optional[str] = Header(default=None, alias="X-API-Key")) -> None:
    """Enforce X-API-Key header whenever POLYMER_COPILOT_API_KEY is configured."""
    expected = os.getenv("POLYMER_COPILOT_API_KEY", "").strip()
    if not expected:
        return
    if not x_api_key or not secrets.compare_digest(x_api_key, expected):
        raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key header.")


app = FastAPI(
    title="Polymer & Controlled-Release Formulation Co-Pilot API",
    version="0.1.0",
    description="SciPy pharmacokinetic fitting and scikit-learn elastomer nanocomposite surrogate.",
)

ALLOWED_ORIGINS = _get_allowed_origins()

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-API-Key"],
    allow_private_network=True,
)


@app.middleware("http")
async def private_network_access_middleware(request: Request, call_next):
    """Allow Chromium Private Network Access preflights only for allowlisted origins."""
    response = await call_next(request)
    req_pna = request.headers.get("access-control-request-private-network", "").strip().lower()
    origin = request.headers.get("origin", "").strip()
    is_trusted = bool(origin) and origin in _get_allowed_origins()
    if req_pna == "true" and is_trusted:
        response.headers["Access-Control-Allow-Private-Network"] = "true"
        existing_vary = response.headers.get("Vary", "")
        if "Access-Control-Request-Private-Network" not in existing_vary:
            response.headers["Vary"] = (
                f"{existing_vary}, Access-Control-Request-Private-Network"
                if existing_vary
                else "Access-Control-Request-Private-Network"
            )
    elif "access-control-allow-private-network" in response.headers:
        del response.headers["access-control-allow-private-network"]
    return response

surrogate = NanocompositeSurrogate()


class KineticsJsonRequest(BaseModel):
    time_days: list[float] = Field(..., min_length=3, max_length=2000)
    release_pct: list[float] = Field(..., min_length=3, max_length=2000)
    geometry: GeometryType = "slab"
    m_inf: float = Field(default=100.0, gt=0.0, le=500.0)


class NanocompositePredictRequest(BaseModel):
    nr_latex_phr: float = Field(default=100.0, ge=50.0, le=150.0)
    nanolignin_phr: float = Field(default=3.0, ge=0.0, le=30.0)
    mos2_nanosheets_phr: float = Field(default=1.0, ge=0.0, le=15.0)
    tannic_acid_phr: float = Field(default=1.2, ge=0.0, le=15.0)
    binary_accelerator_phr: float = Field(default=1.5, ge=0.2, le=10.0)


class RagQueryRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=1000)


@app.get("/health")
def health() -> dict:
    info = surrogate.info()
    return {
        "status": "ok",
        "service": "polymer-copilot-backend",
        "scipy_version": scipy.__version__,
        "active_datasets": 2 if info.get("initialized") else 1,
        "surrogate": info,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/references", dependencies=[Depends(require_api_key)])
def get_references() -> dict:
    if not REFERENCES_PATH.exists():
        raise HTTPException(status_code=404, detail="verified_references.json not found.")
    return json.loads(REFERENCES_PATH.read_text(encoding="utf-8"))


@app.post("/api/kinetics/fit", dependencies=[Depends(require_api_key)])
async def fit_kinetics_endpoint(
    request: Request,
    file: Optional[UploadFile] = File(default=None),
    geometry: GeometryType = Form(default="slab"),
    m_inf: float = Form(default=100.0),
    series_column: Optional[str] = Form(default=None),
) -> dict:
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        body = await request.json()
        payload = KineticsJsonRequest.model_validate(body)
        try:
            return fit_kinetics(
                payload.time_days,
                payload.release_pct,
                geometry=payload.geometry,
                m_inf=payload.m_inf,
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    if file is None:
        raise HTTPException(status_code=400, detail="Provide either JSON body or multipart CSV file.")

    raw_bytes = await file.read()
    if len(raw_bytes) > 2 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="CSV file exceeds 2 MB limit.")

    try:
        text = raw_bytes.decode("utf-8-sig")
        df = pd.read_csv(StringIO(text), comment="#")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Malformed CSV: {exc}") from exc

    if df.empty or len(df.columns) < 2:
        raise HTTPException(status_code=422, detail="CSV must contain at least 2 columns (time and release %).")
    if len(df) > 2000:
        raise HTTPException(status_code=422, detail="CSV exceeds 2000 row limit.")

    time_col = next(
        (c for c in df.columns if "time" in c.lower() or c.lower() in {"t", "day", "days"}),
        df.columns[0],
    )
    if series_column and series_column in df.columns:
        rel_col = series_column
    else:
        non_time = [c for c in df.columns if c != time_col]
        rel_col = non_time[0]

    try:
        sub = df[[time_col, rel_col]].apply(pd.to_numeric, errors="raise").dropna()
        result = fit_kinetics(
            sub[time_col].tolist(),
            sub[rel_col].tolist(),
            geometry=geometry,
            m_inf=m_inf,
        )
        result["selected_columns"] = {"time": time_col, "release": rel_col}
        return result
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Invalid numeric release data: {exc}") from exc


@app.post("/api/nanocomposite/predict", dependencies=[Depends(require_api_key)])
def predict_nanocomposite(payload: NanocompositePredictRequest) -> dict:
    return surrogate.predict(payload.model_dump())


@app.post("/api/nanocomposite/train", dependencies=[Depends(require_api_key)])
async def train_nanocomposite(file: UploadFile = File(...)) -> dict:
    raw_bytes = await file.read()
    if len(raw_bytes) > 2 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="CSV file exceeds 2 MB limit.")

    try:
        text = raw_bytes.decode("utf-8-sig")
        df = pd.read_csv(StringIO(text), comment="#")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Malformed CSV: {exc}") from exc

    try:
        summary = surrogate.train_from_dataframe(
            df,
            source_label=file.filename or "Uploaded Experimental CSV",
            is_demo=False,
        )
        return {"status": "recalibrated", **summary}
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/rag/query", dependencies=[Depends(require_api_key)])
def rag_stub(payload: RagQueryRequest) -> dict:
    """Phase 2 adapter stub for optional local llama-server.exe integration."""
    llm_url = os.getenv("LOCAL_LLM_URL", "http://127.0.0.1:8080")
    return {
        "status": "stub_disabled",
        "configured_local_llm_url": llm_url,
        "message": (
            "Local RAG adapter is an optional Phase 2 stub and is not active in MVP mode. "
            "Start llama-server.exe separately when ready to enable literature Q&A."
        ),
        "question_received": payload.question,
    }
