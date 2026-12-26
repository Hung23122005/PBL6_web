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

The scanner waits up to seven minutes and displays backend job errors. A scan keeps running while you open other pages (the Website Scanner menu item shows a spinner) and its progress or result is shown again when you return. The scan job ID is kept in this browser tab's `sessionStorage`, so reloading the page resumes polling the same backend job instead of losing it; one scan runs at a time. The result shows the actual inference mode, validation threshold, HTML/screenshot capture statuses, final URL and any fallback warning. U-PIG returns one selected mode per scan; other modes remain unavailable. Captured PNG previews are held in backend memory for up to 30 minutes (30 images maximum, 6 MB each). The result includes screenshot_url; GET /api/v1/screenshots/{preview_id} returns the image. Expired or evicted previews return 404. Restarting the backend clears previews. Preview URLs are not stored in browser history.

The U-PIG backend allows localhost:5173 and 127.0.0.1:5173 by default. Set CORS_ORIGINS for another frontend origin and restart the backend. The local proxy supplies the configured API key automatically. Website Scanner only requires a website URL. Do not put keys in VITE variables.

Configure CORS on FastAPI for the frontend origin. The backend must validate outbound URLs against SSRF and isolate any browser automation used for website crawling. For static production hosting, configure a reverse proxy for `/backend/upig` to the VPS (or configure backend CORS and HTTPS for a direct API URL). For public deployment keep shared credentials on an authenticated server-side proxy; `VITE_*` variables are visible to browsers and must never contain secrets.

## Local history

Successful results are saved in browser `localStorage` (up to 100). Query strings, fragments, URL credentials, and screenshots are excluded from saved history. The dashboard uses these records; detection rate only appears when saved results include ground-truth labels. Clearing history removes browser-local records only. This storage layer can later be replaced with a database-backed API.
# PBL6_web

## U-PIG Custom CNN backend

Supports be/upig_phase2_resume_8epoch at http://103.157.205.235:1806. Brand Lookup results are displayed separately from the model verdict; unavailable or disabled lookup does not change that verdict. Allow up to seven minutes for capture, optional Brand Lookup and the LLM check of the signs. Model architecture comes from backend metadata. This backend captures screenshots for inference but does not return screenshot previews.

For the web frontend, set CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173 in the backend .env and restart it. Extension scan history and web scan history remain separate; brand lookup payloads are not persisted in history.

Brand Search opens at http://103.157.205.235:8765. Scan enrichment continues to use `brand_analysis` returned by U-PIG; configure the brand service and workers on that backend. This extension is the phishing scanner; the ChatGPT worker extension mentioned in the VPS instructions is a separate extension.

## Admin

Normal users see the dashboard, scanner, history and about pages. The admin opens `/admin` (no menu item links to it), signs in, and gets the **BKB Review** page (`/admin/bkb`) to approve or reject brands proposed for the BKB. The U-PIG backend checks the password against its stored hash and returns a token that expires after 8 hours; the token is kept in `sessionStorage` and sent as `X-Admin-Token`. The backend refuses the review routes without it, so hiding the page is not what protects them.

Local setup can set `UPIG_API_KEY` in ignored `.env.local`. Vite dev/preview adds it on the server for `/api/v1/` proxy requests. Restart Vite after changing it. The key is not included in frontend JavaScript.

## Brand identification display

Scans consume normalized `result.brand_analysis` from the U-PIG API, as defined in `../bephishing/app/brand_lookup.py`; the browser does not create a duplicate brand-service job. Both clients display the brand name, organization, registered domain, aliases, reported official domains, logo (bounded raster data or a returned HTTP(S) URL), confidence, original reasoning and expandable verification sources. Failed logos show a placeholder. Official-domain matching and the upstream official-site opinion remain separate, and neither changes the U-PIG verdict. Pending, missing, UNKNOWN and UNAVAILABLE brand data have explicit states. Brand payloads remain excluded from local scan history.

## Model evidence

Scans are submitted with `"explain": true`, so completed results carry `result.xai` from the U-PIG API (`../bephishing/app/upig_model.py`, `summarize_xai`; computed on the same URL, HTML and screenshot that were scored). The **Model evidence** panel shows:

- the URL + HTML score against its threshold, the final score with the screenshot, how many logits the screenshot moved it (within its cap) and whether it changed the decision, plus the screenshot model's own score (`xai.decision`, or the top-level `text_probability`, `text_threshold` and `screenshot_effect` when XAI is missing);
- the readable signs measured by Shapley over the signs found on the page (`xai.signs`, titles from the backend), the ones that count as reasons first, with the score without each sign and the page parts it names;
- exact Shapley values of each input (HOST, PATH, HTML, IMAGE) and of the links between them (`xai.nodes`, `xai.relations`);
- Integrated-Gradients attributions of the URL/HTML statistics and of the text spans (`xai.top_features`, `xai.top_text_regions`);
- the strongest Grad-CAM cells drawn over the captured screenshot (`xai.gradcam`).

Scores are phishing-logit units (above 0 toward phishing); Shapley values and Integrated Gradients are separate views and are never added. All fields are type-checked and length-bounded in `src/utils/xai.ts`; page text is untrusted and rendered as text only. `xai.status` other than `OK` shows a short "not available" note. Local history keeps the XAI (it holds no images).

The Vietnamese explanation (`result.explanation_url`) is shown above the brand. The backend looks up RAG sources only for a page judged PHISHING, so a benign page shows no source status. Its signs are those left after the backend's LLM check, while `xai.signs` keeps all of them. `xai.retrieval_queries` is not used. `result.model` names the version that scored the scan (for example `v11`).
