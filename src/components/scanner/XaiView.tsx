import type { ScanResult } from '../../types/scan'
import type { GradCell, ModelXai, XaiDecision, XaiFeature, XaiSign, XaiTerm } from '../../utils/xai'
import { PredictionBadge } from '../ui/Shared'

const percent = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`
const logit = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(2)}`
const NODE_LABELS: Record<string, string> = { HOST: 'Host / domain', PATH: 'URL path & query', HTML: 'Page HTML', IMAGE: 'Screenshot' }
const nodeLabel = (name: string) => NODE_LABELS[name] ?? name
const relationLabel = (name: string) => name.split('_').map(nodeLabel).join(' ↔ ')
const featureLabel = (item: XaiFeature) => `${item.feature.replace(/_/g, ' ')}${item.node ? ` (${nodeLabel(item.node)})` : ''}`
const MODE_LABELS: Record<string, string> = { url: 'URL only', url_html: 'URL + HTML', url_image: 'URL + screenshot', full: 'URL + HTML + screenshot' }
const PART_LABELS: Record<string, string> = { html_bytes: 'HTML', html: 'HTML', path: 'Path', host: 'Host' }
function showValue(value?: number) {
  if (value === undefined) return ''
  if (Math.abs(value - Math.round(value)) < 1e-6) return String(Math.round(value))
  return Math.abs(value) >= 100 ? value.toFixed(0) : Math.abs(value) >= 1 ? value.toFixed(2) : value.toFixed(3)
}

/** One score against its threshold, with the label it gives. */
function ScoreRow({ title, probability, threshold, label }: { title: string; probability: number; threshold: number; label?: 'PHISHING' | 'BENIGN' }) {
  const verdict = label ?? (probability >= threshold ? 'PHISHING' : 'BENIGN')
  return <li className={verdict === 'PHISHING' ? 'danger' : 'success'}>
    <div className="attribution-row"><span>{title}</span><strong>{percent(probability)} <small>threshold {percent(threshold)}</small></strong></div>
    <div className="mode-bar" aria-hidden="true"><span style={{ width: `${Math.max(1, probability * 100)}%` }} /><i style={{ left: `${threshold * 100}%` }} /></div>
  </li>
}

/** URL+HTML decision first, then what the screenshot changed. */
function DecisionBlock({ decision, result }: { decision?: XaiDecision; result: ScanResult }) {
  const textP = decision?.textProbability ?? result.textProbability, textT = decision?.textThreshold ?? result.textThreshold
  const effect = result.screenshotEffect
  const adjustment = decision?.visualAdjustment ?? effect?.adjustment, cap = decision?.visualCap ?? effect?.cap
  const changed = decision ? decision.screenshotChanged : effect?.changedLabel
  const imageP = decision?.imageOnlyProbability ?? effect?.imageOnlyProbability, imageT = decision?.imageOnlyThreshold ?? effect?.imageOnlyThreshold
  if (textP === undefined || textT === undefined) return null
  const finalP = decision?.finalProbability ?? result.phishingProbability, finalT = decision?.finalThreshold ?? result.threshold
  return <div className="mode-scores">
    <h4>How the verdict was reached</h4>
    <ul>
      <ScoreRow title={decision?.textMode === 'url' ? 'URL alone' : 'URL + HTML'} probability={textP} threshold={textT} label={decision?.textLabel} />
      {finalP !== undefined && finalT !== undefined && cap ? <ScoreRow title="Final, with the screenshot" probability={finalP} threshold={finalT} label={decision?.finalLabel ?? result.prediction} /> : null}
    </ul>
    {cap ? <p className="decisive-line">
      <strong>Screenshot:</strong> moved the score by {logit(adjustment ?? 0)} logit (limit ±{cap.toFixed(2)}
      {decision?.visualSaturation !== undefined && `, ${percent(decision.visualSaturation, 0)} of it`}).{' '}
      {changed ? 'It changed the URL + HTML decision.' : 'It did not change the URL + HTML decision.'}
      {imageP !== undefined && ` The screenshot model alone says ${percent(imageP)}${imageT !== undefined ? ` (threshold ${percent(imageT)})` : ''}.`}
    </p> : <p className="microcopy">No usable screenshot for this scan: the verdict comes from the URL{decision?.textMode === 'url' ? '' : ' and the HTML'} only.</p>}
  </div>
}

function SignItem({ item }: { item: XaiSign }) {
  return <li className={`xai-sign ${item.side}`}>
    <div className="attribution-row"><span>{item.title}</span><strong>{logit(item.effect)}</strong></div>
    <div className="xai-sign-meta">
      <span className={`xai-tag ${item.side}`}>{item.side === 'risk' ? 'Risk sign' : 'Trust sign'}</span>
      {item.probabilityWithout !== undefined && <span>without it: {percent(item.probabilityWithout)}</span>}
    </div>
    {item.pieces.length > 0 && <ul className="xai-pieces">{item.pieces.map((piece, index) => <li key={index}><em>{piece.kind}</em> <q>{piece.text}</q></li>)}</ul>}
  </li>
}

/** Readable signs (titles from the backend), measured by Shapley over the signs found on the page. */
function SignsBlock({ xai }: { xai: ModelXai }) {
  if (!xai.signs.length) return null
  const used = xai.signs.filter((item) => item.used), other = xai.signs.filter((item) => !item.used)
  return <div className="xai-block">
    <h4>Readable signs the model relied on</h4>
    {used.length ? <ul className="xai-signs">{used.map((item) => <SignItem key={item.code} item={item} />)}</ul>
      : <p className="microcopy">No named sign moved the score enough to count as a reason for this verdict.</p>}
    {other.length > 0 && <details className="xai-other"><summary>Also on this page, little effect ({other.length})</summary>
      <ul className="xai-signs">{other.map((item) => <SignItem key={item.code} item={item} />)}</ul></details>}
    {xai.probabilityWithoutSigns !== undefined && <p className="microcopy">Without all of these signs the model would score {percent(xai.probabilityWithoutSigns)}. Page text quoted here is shown as found, unverified.</p>}
  </div>
}

function TermList({ title, items, label }: { title: string; items: XaiTerm[]; label: (name: string) => string }) {
  if (!items.length) return null
  const scale = Math.max(1e-6, ...items.map((item) => Math.abs(item.shapley)))
  return <div className={`attribution-column`}><h4>{title}</h4><ul>{[...items].sort((a, b) => Math.abs(b.shapley) - Math.abs(a.shapley)).map((item) =>
    <li key={item.name} className={`xai-term ${item.direction}`}>
      <div className="attribution-row"><span>{label(item.name)}</span><strong>{logit(item.shapley)}</strong></div>
      <div className="attribution-bar" aria-hidden="true"><span style={{ width: `${Math.max(4, Math.abs(item.shapley) / scale * 100)}%` }} /></div>
      {item.probabilityWithout !== undefined && <small>without it: {percent(item.probabilityWithout)}</small>}
    </li>)}</ul></div>
}

function FeatureColumn({ title, items, scale, tone }: { title: string; items: XaiFeature[]; scale: number; tone: 'danger' | 'success' }) {
  return <div className={`attribution-column ${tone}`}><h4>{title}</h4>{items.length === 0
    ? <p className="microcopy">None</p>
    : <ul>{items.map((item) => <li key={`${item.node}-${item.feature}`}>
      <div className="attribution-row"><span>{featureLabel(item)}</span><strong>{showValue(item.value)}</strong></div>
      <div className="attribution-bar" aria-hidden="true"><span style={{ width: `${Math.max(4, Math.abs(item.ig) / scale * 100)}%` }} /></div>
      <small>{logit(item.ig)}</small>
    </li>)}</ul>}</div>
}

/** Strongest Grad-CAM cells of the screenshot, drawn over the captured viewport when the preview is available. */
function GradCamBlock({ xai, preview }: { xai: ModelXai; preview?: string }) {
  const cells: { cell: GradCell; tone: 'phishing' | 'benign' }[] = [
    ...xai.gradcam.phishing.map((cell) => ({ cell, tone: 'phishing' as const })),
    ...xai.gradcam.benign.map((cell) => ({ cell, tone: 'benign' as const })),
  ]
  if (!cells.length) return null
  return <div className="xai-block">
    <h4>Where the screenshot model looked (Grad-CAM)</h4>
    {preview ? <figure className="gradcam-overlay">
      {/* The cells are positioned against the image only, not the caption below it. */}
      <div className="gradcam-frame">
        <img src={preview} alt="Captured screenshot with the regions the model focused on" />
        {cells.map(({ cell, tone }, index) => <span key={index} className={`gradcam-cell ${tone}`} style={{
          left: `${cell.box[0] * 100}%`, top: `${cell.box[1] * 100}%`, width: `${(cell.box[2] - cell.box[0]) * 100}%`,
          height: `${(cell.box[3] - cell.box[1]) * 100}%`, opacity: 0.25 + 0.6 * cell.strength }} />)}
      </div>
      <figcaption>Red: regions that pushed toward phishing. Blue: toward benign. Regions of the 1440×900 capture; they do not identify a brand or a form by themselves.</figcaption>
    </figure> : <p className="microcopy">{xai.gradcam.phishing.length} region(s) pushed toward phishing and {xai.gradcam.benign.length} toward benign; the screenshot preview is not available to draw them.</p>}
  </div>
}

/** The backend `xai` object: decision, readable signs, node/relation Shapley, Integrated Gradients and Grad-CAM. */
export function XaiView({ result, preview }: { result: ScanResult; preview?: string }) {
  const state = result.xai
  const xai = state?.status === 'OK' ? state.xai : undefined
  const decision = xai?.decision
  const hasDecision = (decision ?? result.textProbability) !== undefined
  if (!xai && !hasDecision && state?.status !== 'UNAVAILABLE') return null
  const phishingFeatures = (xai?.topFeatures ?? []).filter((item) => item.ig > 0)
  const benignFeatures = (xai?.topFeatures ?? []).filter((item) => item.ig < 0)
  const scale = Math.max(1e-6, ...(xai?.topFeatures ?? []).map((item) => Math.abs(item.ig)))
  // Closed by default: the plain-language explanation above is what most people need.
  return <details className="panel explanation-panel xai-details" aria-label="Model evidence">
    <summary>Chi tiết kỹ thuật của mô hình <span>Model evidence</span></summary>
    {xai?.label && <p className="explanation-summary"><PredictionBadge value={xai.label} /> {xai.probability !== undefined && xai.threshold !== undefined && `${percent(xai.probability)} against a threshold of ${percent(xai.threshold)}`}{xai.mode && ` · ${MODE_LABELS[xai.mode] ?? xai.mode}`}</p>}
    <DecisionBlock decision={decision} result={result} />
    {state?.status === 'UNAVAILABLE' && <p className="microcopy">The detailed model evidence is not available for this scan{state.reason ? ` (${state.reason})` : ''}.</p>}
    {xai && <>
      <SignsBlock xai={xai} />
      {(xai.nodes.length > 0 || xai.relations.length > 0) && <div className="xai-block">
        <div className="attribution-grid">
          <TermList title="Each input (Shapley)" items={xai.nodes} label={nodeLabel} />
          <TermList title="Links between inputs (Shapley)" items={xai.relations} label={relationLabel} />
        </div>
      </div>}
      {xai.topFeatures.length > 0 && <div className="xai-block"><div className="attribution-grid">
        <FeatureColumn title="Statistics pushing toward phishing" items={phishingFeatures} scale={scale} tone="danger" />
        <FeatureColumn title="Statistics pulling toward benign" items={benignFeatures} scale={scale} tone="success" />
      </div></div>}
      {xai.textRegions.length > 0 && <div className="xai-block"><h4>Text spans that mattered most</h4>
        <ul className="xai-regions">{xai.textRegions.map((item, index) => <li key={index} className={item.direction}>
          <span className="xai-tag">{PART_LABELS[item.part] ?? item.part}</span> <q>{item.text}</q> <strong>{logit(item.ig)}</strong>
        </li>)}</ul></div>}
      <GradCamBlock xai={xai} preview={preview} />
      <p className="microcopy">Scores are in logit units: above 0 pushes toward phishing, below 0 toward benign. Shapley values and Integrated Gradients are separate views; do not add them. They explain the score; they do not prove a page is phishing.
        {xai.igQualityOk === false && ' Integrated Gradients did not converge well for this page: read the statistics with care.'}</p>
    </>}
  </details>
}
