# Polymer & Controlled-Release Formulation Co-Pilot — Progress Log

## Phase 0 — Workspace, Environment Audit & DeepMind Science Plugin Check
**Status:** Completed (2026-12-22)

### Environment Audit (Windows 11)
| Tool / Runtime | Path / Status | Detected Version |
|---|---|---|
| `node` | `C:\Program Files\nodejs\node.exe` | `v24.19.0` (satisfies 20.19+ / 22.12+) |
| `npm` | `C:\Program Files\nodejs\npm.ps1` | `11.17.0` |
| `pnpm` | Not installed (using `npm`) | — |
| `python` | `C:\Users\abina\AppData\Local\Programs\Python\Python313\python.exe` | `Python 3.13.17` |
| `uv` | `C:\Users\abina\AppData\Local\Microsoft\WinGet\Packages\astral-sh.uv_Microsoft.Winget.Source_8wekyb3d8bbwe\uv.exe` | `uv 0.13.7` |
| `git` | `C:\Program Files\Git\cmd\git.exe` | `2.55.0.windows.3` |
| `gh` | `agy-plugin-cli` shim (`AbinR6` authenticated; scopes: `gist, read:org, repo, workflow`) | `gh 2.103.3` |
| `cloudflared` | Not installed (optional tunnel helper documented in `scripts/tunnel-cloudflare.ps1`) | — |
| Chrome / Edge | Installed (`chrome.exe`, `msedge.exe`); Antigravity `/browser` subagent available | — |
| DeepMind Science Plugins | Active (`chemistry`, `scientific-literature`, `structural-biology`, `genomics`, `science-overview`) | Installed |
| `OPENALEX_API_KEY` | Optional in `~/.env` (not set; using keyless rate-limited OpenAlex CLI cleanly) | — |

### Initialized Structure
- `frontend/public/samples/`, `backend/app/`, `backend/tests/`, `data/literature/`, `data/samples/`, `data/schemas/`, `scripts/`, `.github/workflows/`, `.licenses/`
- `.gitignore`, `.env.example`, `PROGRESS.md`

## Phase 1 — Grounded Scientific Metadata & Baseline Datasets
**Status:** Completed (2026-12-22)

### Verified Scientific References (`data/literature/verified_references.json`)
- **Researcher Entity (OpenAlex):** `Abi Santhosh Aprem` (`https://openalex.org/A5075330142`), ORCID `https://orcid.org/0000-0003-0713-8857`, Affiliation: `HLL Lifecare (India)` (`https://openalex.org/I4210092007`, ROR `https://ror.org/00fz6qg20`), `works_count: 43`, `cited_by_count: 1348`.
- **Publications (9 verified via OpenAlex CLI):** Includes *Contraception* 2015 (`10.1016/j.contraception.2015.08.014` — Controlled release of copper from an intrauterine device using a biodegradable polymer), *Int. J. Biol. Macromol.* 2025 (`10.1016/j.ijbiomac.2025.144878`), *Eur. Polym. J.* 2024 (`10.1016/j.eurpolymj.2024.112943`), *Int. J. Biol. Macromol.* 2024 (`10.1016/j.ijbiomac.2024.135887`), *Ind. Crops Prod.* 2022 (`10.1016/j.indcrop.2022.115978`), *J. Control. Release* 2022 (`10.1016/j.jconrel.2022.05.047`), *Int. J. Gynecol. Obstet.* 2015 (`10.1016/j.ijgo.2014.11.023`), *Polym. Test.* 2016 (`10.1016/j.polymertesting.2016.03.010`), and *Int. J. Biol. Macromol.* 2022 (`10.1016/j.ijbiomac.2022.11.054`).
- **Chemicals (7 verified via PubChem PUG-REST CLI):** Copper (CID `23978`), Copper(2+) (CID `27099`), Levonorgestrel (CID `13109`), PLGA (CID `36797`), Tannic Acid (CID `16129778`), Ethyl Acetate (CID `8857`), Molybdenum disulfide (CID `14823`).
- **Skill Compliance:** Recorded `.licenses/literature_search_openalex_LICENSE.txt` and `.licenses/pubchem_database_LICENSE.txt`.

### Sample Datasets & Templates
- `data/samples/cu_iud_plga_release_demo.csv` (explicitly marked as illustrative demo curve)
- `data/samples/nr_nanocomposite_demo.csv` (explicitly marked as illustrative baseline dataset)
- `data/schemas/kinetics_upload_template.csv`, `data/schemas/nanocomposite_upload_template.csv`
- Mirrored to `frontend/public/samples/` and `frontend/public/data/verified_references.json` for zero-backend Browser Mode.

## Phase 2 — Hybrid Python Backend (`backend/`)
**Status:** Completed (2026-12-22)

### Implemented Modules
- `backend/pyproject.toml`: Isolated `uv` environment (`backend/.venv`) with FastAPI, Uvicorn, SciPy `1.18.1`, NumPy, Pandas, scikit-learn `1.10.0`, Pydantic, python-multipart, pytest, httpx.
- `backend/app/kinetics.py`: Nonlinear least-squares fitting via `scipy.optimize.curve_fit` for Zero-Order, First-Order, Higuchi, and Korsmeyer-Peppas (strictly filtered to `Mt/Minf <= 0.60`, returning `included_points` & `excluded_points`), plus `R^2`, `adj_R^2`, `RMSE`, `RSS`, burst diagnostics, and geometry-dependent transport classification (`slab`, `cylinder`, `sphere`).
- `backend/app/nanocomposite.py`: Thread-safe `GaussianProcessRegressor` (Matérn 5/2 + WhiteKernel) surrogate trained on `nr_nanocomposite_demo.csv`, returning uncertainty bands (`std`), neat NR baseline comparison, out-of-distribution (OOD) flags, and live in-memory recalibration via CSV upload.
- `backend/app/main.py`: FastAPI endpoints (`/health`, `/api/kinetics/fit`, `/api/nanocomposite/predict`, `/api/nanocomposite/train`, `/api/references`, `/api/rag/query` stub) with strict `ALLOWED_ORIGINS` CORS and optional `X-API-Key` guard.
- `backend/tests/test_api.py`: 7/7 tests passing (`uv run pytest -v`).
- `scripts/start-local.ps1`, `scripts/tunnel-cloudflare.ps1`: Local engine launcher and opt-in Cloudflare Quick Tunnel helper.

## Phase 3 & Phase 4 — Scientific Frontend, Parity Tests & Visual QA
**Status:** Completed (2026-12-22)

### Frontend Architecture (`frontend/`)
- **Stack:** React 19 (`19.3.1`), TypeScript, Vite (`8.4.5`, `base: '/polymer-copilot/'`), Tailwind CSS v4 (`@tailwindcss/vite`), Apache ECharts (`6.1.0`, modular tree-shaken Canvas + offscreen SVG export), Lucide React (`1.95.0`).
- **Workbench Views:**
  1. `KineticsWorkbench.tsx`: Pre-loaded CuT380 demo (`uncoated_pct` vs `plga_coated_pct`), drag-and-drop CSV upload, geometry selector (`Thin Film`, `Cylinder`, `Sphere`), toggleable 4-model overlays, burst-zone & `Mt/M∞ ≤ 0.60` valid Korsmeyer–Peppas fit window annotations, residuals plot, model comparison matrix, and 300 DPI PNG / Vector SVG export.
  2. `NanocompositeExplorer.tsx`: 5 formulation sliders (`phr`), live animated SVG polymer matrix cross-section (`PolymerCrossSectionSvg.tsx`), 5 property cards (`±σ` uncertainty & delta vs neat NR), ECharts multi-property radar, OOD warnings, and lab CSV recalibration.
  3. `LiteratureReference.tsx`: OpenAlex verified profile for Dr. Abi Santhosh Aprem (`43` works, `1,348` citations), 9 verified publications with DOIs, and 7 PubChem chemical cards with one-click SMILES copy.
- **Browser Fallback Parity (`frontend/src/lib/kineticsFallback.ts` & `nanocompositeFallback.ts`):**
  - Pure TypeScript Levenberg–Marquardt NLLS & RBF Gaussian Process surrogate.
  - `npx vitest run`: `3/3` tests passing (`ΔR² ≤ 0.005` and `Δn ≤ 0.02` vs Python SciPy on both PLGA-coated and uncoated CuT380 demo series).
- **Build & QA:**
  - `npx tsc -b`: 0 errors; `npm run build`: clean `dist/` with `/polymer-copilot/` asset paths.
  - `uv run pytest -v`: `7/7` backend tests passing.
  - Connected Mode (`127.0.0.1:8000` + `127.0.0.1:4173`) and Browser Fallback Mode (`○ Browser Mode`) verified visually via headless Edge screenshots across tabs; fixed ECharts y-axis/legend overlap and added `min-w-0` grid guards for mobile tables.
  - Note: Antigravity `/browser` subagent reported Chrome `DevToolsActivePort` not enabled in user's active Chrome profile; visual inspection completed via isolated headless Edge profile and will re-attempt `/browser` on the live GitHub Pages URL.

## Phase 5 & Phase 6 — Security Hardening, GitHub Pages Deployment & Handover
**Status:** Completed (2026-12-22)

### Security & Workflow Hardening
- `.gitignore`: Excludes `.env*` (keeping `.env.example`), `backend/.venv/`, `node_modules/`, `dist/`, `__pycache__/`, `.pytest_cache/`, and temporary QA artifacts.
- Secret scan on untracked files prior to initial commit: `0` hits.
- `.github/workflows/deploy-pages.yml`:
  - Least-privilege `permissions` (`contents: read` at top level; `pages: write`, `id-token: write` on `deploy` job).
  - `concurrency: { group: "pages", cancel-in-progress: false }`.
  - SHA-pinned actions (`actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1` `# v7.0.1` with `persist-credentials: false`, `actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` `# v7.2.0` on Node 24, `actions/configure-pages@45bfe0192ca1faeb007ade9deae92b16b8254a0d` `# v6.0.0`, `actions/upload-pages-artifact@184611a949513b20f61dfa428290541c8711cfdf` `# v5.0.1`, `actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346` `# v5.0.1`).

### Verification & Deployment Checklist
- [x] `backend/`: `uv run pytest -v` — **7/7 passed** (`test_health_endpoint`, `test_csv_kinetics_fit_and_kp_truncation`, `test_kp_truncation_recovers_true_exponent_despite_late_saturation`, `test_geometry_dependent_mechanism_classification`, `test_malformed_csv_rejected`, `test_nanocomposite_predict_and_ood_warning`, `test_api_key_guard_when_configured`).
- [x] `frontend/`: `npx tsc -b` — **0 errors**.
- [x] `frontend/`: `npx vitest run` — **3/3 parity tests passed** (`ΔR² ≤ 0.005`, `Δn ≤ 0.02` vs Python SciPy).
- [x] `frontend/`: `npm run build` — **clean `dist/`** with `/polymer-copilot/` base paths.
- [x] Initial Commit SHA: `4df845643f45bbf5300a37901c94670937dccedb`
- [x] GitHub Repository: `https://github.com/AbinR6/polymer-copilot`
- [x] GitHub Actions Run (Initial Deploy): `https://github.com/AbinR6/polymer-copilot/actions/runs/51013148077` (green: `build` 17s, `deploy` 11s)
- [x] Live GitHub Pages URL: `https://abinr6.github.io/polymer-copilot/` (HTTP 200 across all pages/CSVs/JSON + visual verification across all 3 tabs in Browser Mode)

## Live Local Presentation Prep (GitHub Pages + Loopback FastAPI)
**Status:** Completed (2026-12-22)

### Changes Made (Local Only)
- `backend/app/main.py`: Added `allow_private_network=True` to `CORSMiddleware` and `private_network_access_middleware` so Chromium Private/Local Network Access (`Access-Control-Request-Private-Network: true`) returns `Access-Control-Allow-Private-Network: true` **only** for origins in `ALLOWED_ORIGINS` (stripping it for untrusted origins, zero wildcard `*`).
- `backend/tests/test_api.py`: Added `test_cors_and_private_network_access_preflight` verifying trusted (`https://abinr6.github.io`) vs untrusted (`https://evil.example.com`) `OPTIONS` preflight headers.
- `scripts/present-local.ps1`: Added one-command presentation launcher binding strictly to `127.0.0.1:8000`, reusing healthy existing backend or reporting PID conflict, clearing session `POLYMER_COPILOT_API_KEY`, setting `ALLOWED_ORIGINS`, polling `/health`, opening `https://abinr6.github.io/polymer-copilot/`, and terminating only its child Uvicorn process tree on exit.

### Verification Results
- `uv run pytest -v`: **8/8 passed**.
- `curl.exe` checks against `127.0.0.1:8000`: `/health` (`200 OK`), `OPTIONS /api/kinetics/fit` trusted origin (`200 OK` with `Access-Control-Allow-Origin: https://abinr6.github.io` & `Access-Control-Allow-Private-Network: true`), untrusted origin (`400 Bad Request` without allow headers), `POST /api/kinetics/fit` (`200 OK`), `POST /api/nanocomposite/predict` (`200 OK`).
- Live browser E2E (`https://abinr6.github.io/polymer-copilot/` -> `http://127.0.0.1:8000`): Verified green `Local Engine Connected (SciPy 1.18.1)`, Tab 1 `SciPy NLLS`, Tab 2 `scikit-learn GP`, and `0` CORS/PNA errors (noting Chromium's interactive Local Network Access permission prompt requires clicking **Allow**).
- Port `8000` stopped cleanly after QA (`0` listening sockets).
