# Polymer & Controlled-Release Formulation Co-Pilot

A publication-grade scientific informatics workbench tailored to **Dr. Abi Santhosh Aprem's** polymer chemistry, biodegradable controlled-release medical device (e.g., PLGA-coated CuT380 / hormonal IUDs), and natural rubber nanocomposite research at **HLL Lifecare Limited**.

**Live Web App (GitHub Pages):** [https://abinr6.github.io/polymer-copilot/](https://abinr6.github.io/polymer-copilot/)

---

## Key Capabilities

1. **Controlled-Release Kinetics Workbench**
   - Fits **Zero-Order**, **First-Order**, **Higuchi**, and **Korsmeyer–Peppas** models.
   - Strictly restricts Korsmeyer–Peppas fitting to points satisfying **`Mt/M∞ ≤ 0.60`**, explicitly reporting included vs. excluded points.
   - Geometry-aware Ritger–Peppas transport classification (`Thin Film / Slab`, `Cylinder`, `Sphere`), burst-release diagnostics, fit residuals plot, and one-click **300 DPI PNG** & **Vector SVG** export.
2. **Natural Rubber Nanocomposite Explorer**
   - Interactive formulation sliders (`NR Latex`, `Nanolignin`, `MoS₂ Nanosheets`, `Tannic Acid`, `Binary Accelerator` in phr).
   - Live animated SVG polymer matrix cross-section illustrating nanolignin dispersion, tannic acid–exfoliated MoS₂ platelets, and sulfur crosslinks.
   - Real-time Gaussian Process surrogate predictions (`Tensile Strength`, `300% Modulus`, `Elongation at Break`, `Cure Time t₉₀`, `Antimicrobial Index`) with `±σ` uncertainty, Neat NR baseline radar comparison, Out-of-Distribution (OOD) warnings, and experimental CSV recalibration.
3. **Verified Literature & Reference Chemicals**
   - Bibliographic records verified via **OpenAlex** (`https://help.openalex.org/`) and chemical identifiers retrieved via **PubChem PUG-REST** (`https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest`).
4. **Hybrid Compute Architecture (Local Engine + Zero-Backend Fallback)**
   - Automatically connects to the local FastAPI (`SciPy` + `scikit-learn`) engine when running on your workstation.
   - Gracefully switches to **Browser Mode** (pure TypeScript Levenberg–Marquardt NLLS & RBF Gaussian Process surrogate) when offline or hosted on GitHub Pages—your uploaded CSV data never leaves your browser.

---

## Running Locally

### 1. Start the Local Python Engine (Optional — enables SciPy & scikit-learn)
```powershell
cd C:\Dev\polymer-copilot
.\scripts\start-local.ps1
```
First-time backend setup (via `uv`):
```powershell
cd C:\Dev\polymer-copilot\backend
uv sync
uv run pytest -v
```

### 2. Start the Frontend Dev Server
```powershell
cd C:\Dev\polymer-copilot\frontend
npm install
npm run dev
```
Open `http://localhost:5173/polymer-copilot/`. The status pill in the top-right will turn green (`● Local Engine Connected`) automatically when FastAPI is running on `127.0.0.1:8000`.

### 3. Optional: Remote Tunnel via Cloudflare (`cloudflared`)
If you want the live GitHub Pages app to talk to your laptop's Python engine remotely:
1. Set an API key in PowerShell before starting both scripts:
   ```powershell
   $env:POLYMER_COPILOT_API_KEY = "replace-with-a-strong-random-token"
   ```
2. Start the backend (`.\scripts\start-local.ps1`) and in a second terminal run:
   ```powershell
   .\scripts\tunnel-cloudflare.ps1
   ```
3. Paste the generated `https://*.trycloudflare.com` URL and your `X-API-Key` into the **Backend Status Pill** popover on the web app (stored only in your browser's `localStorage`).

---

## Scientific Data Transparency

| Artifact | Source & Verification | Usage Scope |
|---|---|---|
| `data/literature/verified_references.json` | **Verified** via OpenAlex API (Author `A5075330142`, ORCID `0000-0003-0713-8857`, 9 publications) & PubChem PUG-REST (7 CIDs) | Author profile, DOIs, citation counts, molecular formulas, MW, InChIKeys, SMILES |
| `data/samples/cu_iud_plga_release_demo.csv` | **Illustrative Demo Curve** synthesized from published qualitative burst vs. PLGA-controlled release behavior (not raw lab measurements) | Pre-loaded demo curve & parity test fixture; replace with your HPLC/AAS CSV |
| `data/samples/nr_nanocomposite_demo.csv` | **Illustrative Baseline Dataset** (N=18 synthetic formulations spanning neat NR to lignin/MoS₂/tannic acid hybrids) | Default demo surrogate model; recalibrate via **Calibrate with Lab CSV** |
| `data/schemas/*.csv` | Template schemas for user uploads | Downloadable templates inside the UI |
