import { useEffect, useState } from 'react'
import { Check, ExternalLink, Lightbulb, LoaderCircle, ScanSearch, ShieldCheck, ShieldX, TriangleAlert } from 'lucide-react'
import type { ScanResult } from '../../types/scan'
import { getExplanation, isScanId, type ExplanationSign, type ExplanationSource, type UserExplanation } from '../../services/explanation'
import { saveExplanation } from '../../services/history'

function Source({ source }: { source: ExplanationSource }) {
  // Published figures are our wording, so only real quotes get quotation marks (same as the mobile app).
  const shown = source.quote ? `“${source.text ?? source.quote}”` : source.text
  // What this page itself showed for the sign goes right under the quote, so two pages with the same sign read differently.
  return <div className="explain-source">{shown && <p className={source.quote ? 'quoted' : undefined}>{shown}</p>}
    {source.observed && <p className="explain-observed"><ScanSearch size={14} aria-hidden="true" /><span>{source.observed}</span></p>}
    <a href={source.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Nguồn: {source.title}</a></div>
}
function Signs({ title, hint, signs }: { title: string; hint?: string; signs: ExplanationSign[] }) {
  if (!signs.length) return null
  return <div className="explain-block"><h3>{title}</h3>{hint && <p className="explain-hint">{hint}</p>}<ul className="explain-signs">{signs.map((sign) => <li key={sign.id}>
    <div className="explain-sign-head"><strong>{sign.title}</strong></div>
    {sign.seen && <p className="explain-seen">{sign.seen}</p>}{sign.why && <p className="explain-why">{sign.why}</p>}{sign.source && <Source source={sign.source} />}</li>)}</ul></div>
}

/** "Giải thích kết quả": the backend's plain-language explanation of this scan, written in Vietnamese by the backend. */
export function ExplanationView({ result }: { result: ScanResult }) {
  const saved = result.userExplanation
  const scanId = isScanId(result.id) ? result.id : undefined
  // Fetched explanations are kept with the scan they belong to, so another result never shows a stale one.
  const [fetched, setFetched] = useState<{ id: string; explanation?: UserExplanation; note?: string }>()
  const settled = saved && saved.sourcesStatus !== 'pending'
  const hasSaved = Boolean(saved)
  const savedText = JSON.stringify(saved ?? null)
  useEffect(() => {
    if (!scanId || settled) return          // a saved scan without an explanation is asked for too: the backend keeps it for an hour
    const controller = new AbortController()
    const earlier = JSON.parse(savedText) as UserExplanation | null
    let timer: number | undefined, tries = 0, kept = savedText
    // Kept with the scan in History as soon as it arrives, and again when its sources are in.
    const keep = (explanation: UserExplanation) => { const text = JSON.stringify(explanation); if (text !== kept && saveExplanation(scanId, explanation)) kept = text }
    const load = () => {
      void getExplanation(scanId, controller.signal).then((state) => {
        if (controller.signal.aborted) return
        const waiting = (state.status === 'queued' || state.status === 'running') && ++tries < 75      // about 5 minutes
        const found = state.explanation ?? (state.status === 'expired' ? earlier ?? undefined : undefined)
        if (found) {
          // No more waiting: sources that never came are shown as unavailable, not as still loading.
          const explanation = waiting || found.sourcesStatus !== 'pending' ? found : { ...found, sourcesStatus: 'unavailable' as const }
          setFetched({ id: scanId, explanation })
          keep(explanation)
        } else if (!waiting) setFetched({ id: scanId, note: state.status === 'expired' ? 'Lời giải thích của lần quét này không còn trên máy chủ (chỉ giữ trong 1 giờ). Hãy quét lại địa chỉ này để xem giải thích.' : state.reason ?? 'Máy chủ không tạo được lời giải thích cho lần quét này.' })
        if (waiting) timer = window.setTimeout(load, 4000)
      }).catch(() => {
        if (controller.signal.aborted) return
        if (++tries < 5) timer = window.setTimeout(load, 4000)
        else if (!earlier) setFetched({ id: scanId, note: 'Không tải được lời giải thích từ máy chủ.' })
      })
    }
    load()
    return () => { controller.abort(); window.clearTimeout(timer) }
    // savedText is read once when polling starts; saving the explanation must not restart the polling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanId, settled, hasSaved])
  const current = fetched?.id === scanId ? fetched : undefined
  const explanation = current?.explanation ?? saved
  if (!explanation) {
    if (current?.note) return <section className="panel explain-panel"><p className="microcopy">{current.note}</p></section>
    return scanId ? <section className="panel explain-panel"><p className="microcopy"><LoaderCircle size={14} className="spin" /> Đang tạo phần giải thích…</p></section> : null
  }
  // Headings follow the label, not the colour, as in the mobile app.
  const low = explanation.label === 'BENIGN' || (explanation.label !== 'PHISHING' && explanation.level === 'low')
  const originals = [...new Set([...explanation.reasons, ...explanation.facts].map((sign) => sign.source).concat(explanation.adviceSource).flatMap((source) => source?.text && source.quote ? [`${source.title}: “${source.quote}”`] : []))]
  return <section className={`panel explain-panel explain-${explanation.level}`} aria-label="Giải thích kết quả" lang="vi">
    <div className="explain-title"><Lightbulb size={22} /><h2>Giải thích kết quả</h2></div>
    <div className="explain-head"><div className="explain-icon">{explanation.level === 'low' ? <ShieldCheck size={26} /> : <ShieldX size={26} />}</div><div><h3>{explanation.headline}</h3><p>{explanation.summary}</p></div></div>
    <Signs title={low ? 'Vì sao chưa thấy đáng ngờ' : 'Dấu hiệu khiến trang bị nghi ngờ'} signs={explanation.reasons} />
    <Signs title={low ? 'Cần để ý' : 'Trang này còn có'} hint={low ? undefined : 'Các điểm này có trên trang nhưng không phải lý do chính của kết quả.'} signs={explanation.facts} />
    {(explanation.advice.length > 0 || explanation.ifHarmed) && <div className="explain-block"><h3>Bạn nên làm gì</h3><ul className="explain-advice">{explanation.advice.map((item) => <li key={item}><Check size={17} /><span>{item}</span></li>)}
      {explanation.ifHarmed && <li className="explain-harmed"><TriangleAlert size={17} /><strong>{explanation.ifHarmed}</strong></li>}</ul>{explanation.adviceSource && <Source source={explanation.adviceSource} />}</div>}
    {explanation.sourcesStatus === 'pending' && <div className="explain-pending" role="status"><span>Đang tìm nguồn dẫn chứng uy tín…</span><div className="loading-bars"><i /><i /><i /></div></div>}
    {explanation.sourcesStatus === 'unavailable' && <p className="microcopy">Chưa lấy được nguồn dẫn chứng cho lần quét này.</p>}
    {(explanation.technical.length > 0 || originals.length > 0 || explanation.notes.length > 0) && <details className="explain-technical"><summary>Chi tiết kỹ thuật</summary><dl>{explanation.technical.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
      {originals.map((line) => <p className="microcopy" key={line}>Nguyên văn, {line}</p>)}{explanation.notes.map((note) => <p className="microcopy" key={note}>{note}</p>)}</details>}
  </section>
}
