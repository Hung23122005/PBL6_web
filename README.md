# PhishGuard AI frontend

A React + TypeScript research dashboard for AI-assisted phishing website detection. It connects to the VPS U-PIG backend and shows model readiness. It never generates demo predictions.

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

On Windows PowerShell, use `Copy-Item .env.example .env.local`. Keep `VITE_API_URL=/backend/upig`; Vite dev and preview proxy this path to `UPIG_API_URL=http://103.157.205.235:1806` to avoid VPS CORS restrictions. Restart Vite after changing environment variables. Without an environment file, the frontend uses the same proxy defaults.

```bash
npm run build
npm run lint
```

## API integration

The client connects through `/backend/upig` to U-PIG at http://103.157.205.235:1806 by default. Set VITE_API_URL to override it; restart Vite after changes.

| Endpoint | Purpose |
| --- | --- |
| GET /health | Model readiness (model_loaded) |
| GET /api/v1/model | U-PIG availability and architecture |
| POST /api/v1/predict | URL-only prediction |
| POST /api/v1/scans | Queue a crawl and prediction with { "url": "https://example.org/" } |
| GET /api/v1/scans/{scan_id} | Poll every second until completed or failed |

The scanner waits up to six minutes, displays backend job errors, and cancels polling when leaving the scanner. Cancelling polling does not stop the backend job. The result shows the actual inference mode, validation threshold, HTML/screenshot capture statuses, final URL and any fallback warning. U-PIG returns one selected mode per scan; other modes remain unavailable. Captured PNG previews are held in backend memory for up to 30 minutes (30 images maximum, 6 MB each). The result includes screenshot_url; GET /api/v1/screenshots/{preview_id} returns the image. Expired or evicted previews return 404. Restarting the backend clears previews. Preview URLs are not stored in browser history.

The U-PIG backend allows localhost:5173 and 127.0.0.1:5173 by default. Set CORS_ORIGINS for another frontend origin and restart the backend. The local proxy supplies the configured API key automatically. Website Scanner only requires a website URL. Do not put keys in VITE variables.

Configure CORS on FastAPI for the frontend origin. The backend must validate outbound URLs against SSRF and isolate any browser automation used for website crawling. For static production hosting, configure a reverse proxy for `/backend/upig` to the VPS (or configure backend CORS and HTTPS for a direct API URL). For public deployment keep shared credentials on an authenticated server-side proxy; `VITE_*` variables are visible to browsers and must never contain secrets.

## Local history

Successful results are saved in browser `localStorage` (up to 100). Query strings, fragments, URL credentials, and screenshots are excluded from saved history. The dashboard uses these records; detection rate only appears when saved results include ground-truth labels. Clearing history removes browser-local records only. This storage layer can later be replaced with a database-backed API.
# PBL6_web

## U-PIG Custom CNN backend

Supports be/upig_phase2_resume_8epoch at http://103.157.205.235:1806. Brand Lookup results are displayed separately from the model verdict; unavailable or disabled lookup does not change that verdict. Allow up to six minutes for capture and optional Brand Lookup. Model architecture comes from backend metadata. This backend captures screenshots for inference but does not return screenshot previews.

For the web frontend, set CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173 in the backend .env and restart it. Extension scan history and web scan history remain separate; brand lookup payloads are not persisted in history.

Brand Search opens at http://103.157.205.235:8765. Scan enrichment continues to use `brand_analysis` returned by U-PIG; configure the brand service and workers on that backend. This extension is the phishing scanner; the ChatGPT worker extension mentioned in the VPS instructions is a separate extension.

Local setup can set `UPIG_API_KEY` in ignored `.env.local`. Vite dev/preview adds it on the server for `/api/v1/` proxy requests. Restart Vite after changing it. The key is not included in frontend JavaScript.

## Brand identification display

Scans consume normalized `result.brand_analysis` from the U-PIG API, as defined in `../bephishing/app/brand_lookup.py`; the browser does not create a duplicate brand-service job. Both clients display the brand name, organization, registered domain, aliases, reported official domains, logo (bounded raster data or a returned HTTP(S) URL), confidence, original reasoning and expandable verification sources. Failed logos show a placeholder. Official-domain matching and the upstream official-site opinion remain separate, and neither changes the U-PIG verdict. Pending, missing, UNKNOWN and UNAVAILABLE brand data have explicit states. Brand payloads remain excluded from local scan history.
