import { useEffect, useState } from 'react'
import { AlertTriangle, Clock3, ExternalLink, Globe2, ImageOff, Layers3, ShieldAlert, ShieldCheck } from 'lucide-react'
import type { ScanResult } from '../../types/scan'
import { formatDate, formatModelScore, formatPercent, riskLevel } from '../../utils/format'
import { PredictionBadge, SectionHead } from '../ui/Shared'
import { BrandAnalysisView } from './BrandAnalysisView'
import { ExplanationView } from './ExplanationView'

const modeNames = ['URL-only', 'URL + HTML', 'URL + Image', 'Full'] as const
const savedNotes = {
  loading: 'Viewing a saved result. Loading its logos, screenshot and explanation from the Drive archive…',
  waiting: 'Viewing a saved result. Its Drive copy is not ready yet: it is written a few minutes after the scan, once the explanation has its sources. Trying again…',
  restored: 'Viewing a saved result. Logos, screenshot and explanation were loaded from the Drive archive.',
  none: 'Viewing a saved result. This scan has no Drive copy to load its logos and screenshot from; scan again to see them.',
}
export function ScanResultView({ result, historical = false, archive, brandPending = false }: { result: ScanResult; historical?: boolean; archive?: keyof typeof savedNotes; brandPending?: boolean }) {
  const phishing = result.prediction === 'PHISHING'
  const [failedScreenshot, setFailedScreenshot] = useState<string>()
  const [imagePreview, setImagePreview] = useState<{ source: string; url: string }>()
  const preview = imagePreview?.source === result.screenshotUrl ? imagePreview?.url : undefined
  useEffect(() => {
    let blobUrl: string | undefined
    const controller = new AbortController()
    const source = result.screenshotUrl
    if (source) {
      void fetch(source, { signal: controller.signal }).then(async response => {
        if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return
        const blob = await response.blob()
        if (controller.signal.aborted) return
        blobUrl = URL.createObjectURL(blob); setImagePreview({ source, url: blobUrl })
      }).catch(() => undefined)
    }
    return () => { controller.abort(); if (blobUrl) URL.revokeObjectURL(blobUrl) }
  }, [result.screenshotUrl])
  return <div className="result-stack" aria-live="polite">
    {result.warning && <div className="notice subtle" role="status"><AlertTriangle size={17} /><span>{result.warning}</span></div>}
    {result.crawlStatus && result.crawlStatus !== 'ok' && <div className="notice subtle" role="status"><AlertTriangle size={17} /><span>Website crawl {result.crawlStatus}. Prediction uses {result.inferenceMode} with the available inputs.{result.crawlError && ` ${result.crawlError}`}</span></div>}
    {historical && <div className="notice subtle"><Clock3 size={17} /><span>{archive ? savedNotes[archive] : 'Viewing a saved result. Screenshots are not stored in browser history.'}</span></div>}
    <section className={`verdict-card ${phishing ? 'danger' : 'success'}`} aria-label="Final prediction"><div className="verdict-icon">{phishing ? <ShieldAlert size={34} /> : <ShieldCheck size={34} />}</div><div className="verdict-copy"><span className="eyebrow">FINAL PREDICTION</span><h2>{phishing ? 'Potential phishing detected' : 'No phishing detected'}</h2><p>{phishing ? 'The model flagged this website as potentially unsafe.' : 'The model classified this website as benign. Continue to use caution.'}</p></div><PredictionBadge value={result.prediction} /></section>
    <ExplanationView result={result} />
    <BrandAnalysisView analysis={result.brandAnalysis} pending={brandPending} />
    <div className="result-grid"><section className="panel probability-panel"><SectionHead eyebrow="MODEL OUTPUT" title="Phishing model score" /><div className="probability-value">{formatModelScore(result.phishingProbability)}</div><div className="progress-track" role="progressbar" aria-label="Phishing model score" aria-valuetext={formatModelScore(result.phishingProbability)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={result.phishingProbability === undefined ? undefined : Math.round(result.phishingProbability * 100)}><span style={{ width: `${(result.phishingProbability ?? 0) * 100}%` }} /></div><div className="progress-labels"><span>0% Low</span><span>100% High</span></div><div className="risk-line"><span>Risk band</span><strong>{riskLevel(result.phishingProbability)}</strong></div><p className="microcopy">This is the model output, not a guarantee of correctness. Scores near 0 or 1 can still be wrong. Risk bands use UI thresholds (20%, 50%, 80%).</p></section>
      <section className="panel"><SectionHead eyebrow="SCAN DETAILS" title="Website information" /><dl className="detail-list"><div><dt>Submitted URL</dt><dd className="break-url">{result.url}</dd></div><div><dt>Domain</dt><dd>{result.domain}</dd></div><div><dt>Scanned at</dt><dd>{formatDate(result.scannedAt)}</dd></div><div><dt>Model</dt><dd>{result.modelName}</dd></div><div><dt>Inference mode</dt><dd>{result.inferenceMode}</dd></div>{result.httpStatus !== undefined && <div><dt>HTTP status</dt><dd>{result.httpStatus}</dd></div>}{result.crawlStatus && <div><dt>Crawl status</dt><dd>{result.crawlStatus}</dd></div>}{result.threshold !== undefined && <div><dt>Decision threshold</dt><dd>{formatPercent(result.threshold)}</dd></div>}{result.htmlStatus && <div><dt>HTML capture</dt><dd>{result.htmlStatus}</dd></div>}{result.screenshotStatus && <div><dt>Screenshot capture</dt><dd>{result.screenshotStatus}</dd></div>}{result.finalUrl && <div><dt>Final URL</dt><dd className="break-url">{result.finalUrl}</dd></div>}</dl></section></div>
    <div className="result-grid"><section className="panel preview-panel"><SectionHead eyebrow="VISUAL EVIDENCE" title="Website preview" />{preview && failedScreenshot !== result.screenshotUrl ? <img src={preview} onError={() => setFailedScreenshot(result.screenshotUrl)} alt={`Screenshot of ${result.domain} returned by the backend`} loading="lazy" /> : <div className="preview-empty"><ImageOff size={28} /><strong>{result.screenshotStatus?.startsWith("CAPTURED") ? "Screenshot preview unavailable" : "Screenshot unavailable"}</strong><span>{result.screenshotStatus?.startsWith("CAPTURED") ? "The screenshot was captured for inference, but this backend did not return a preview, or the preview expired." : "The backend did not provide a website screenshot."}</span></div>}</section><section className="panel"><SectionHead eyebrow="MULTIMODAL ANALYSIS" title="Inference modes" /><div className="mode-list">{modeNames.map((name) => { const mode = result.modes.find((item) => item.mode === name); return <div className="mode-row" key={name}><div className="mode-icon">{name === 'URL-only' ? <Globe2 size={18} /> : <Layers3 size={18} />}</div><div className="mode-main"><strong>{name}</strong><span>{mode?.available ? 'Data available' : 'Not returned by backend'}</span></div><div className="mode-output">{mode?.available && mode.prediction ? <><PredictionBadge value={mode.prediction} /><small>{formatModelScore(mode.phishingProbability)}</small></> : <span className="dash">—</span>}</div></div> })}</div></section></div>
    <div className="notice security"><AlertTriangle size={19} /><div><strong>Security notice</strong><p>AI predictions can be wrong. A benign result does not guarantee that a website is safe. Avoid entering sensitive information unless you independently trust the site.</p></div><ExternalLink size={16} className="notice-end" /></div>
  </div>
}
