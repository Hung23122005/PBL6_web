/**
 * Reads the U-PIG `xai` object (sent when a scan is submitted with `"explain": true`) and the related top-level
 * fields `text_probability`, `text_threshold` and `screenshot_effect`. Every score is in phishing-logit units:
 * > 0 pushes toward PHISHING, < 0 toward BENIGN. Node/relation Shapley, readout terms and Integrated Gradients are
 * separate views with different baselines: they are shown side by side, never added.
 * Everything is bounded and type-checked; page text is untrusted and is only ever rendered as text.
 * `xai.retrieval_queries` (search queries for a RAG service) is deliberately not read.
 */
import type { Prediction } from '../types/scan'

export type Direction = 'phishing' | 'benign' | 'neutral'
/** URL+HTML decision first, then how much the screenshot moved it (v6–v8; absent for v5). */
export interface XaiDecision {
  textMode?: 'url' | 'url_html'
  textProbability: number
  textThreshold: number
  textLabel: Prediction
  finalProbability?: number
  finalThreshold?: number
  finalLabel?: Prediction
  screenshotChanged: boolean
  visualAdjustment?: number
  visualCap?: number
  visualSaturation?: number
  imageShare?: number
  imageOnlyProbability?: number
  imageOnlyThreshold?: number
}
/** Exact Shapley value of one graph node (HOST, PATH, HTML, IMAGE) or one relation between two nodes. */
export interface XaiTerm { name: string; shapley: number; probabilityWithout?: number; direction: Direction }
/** Integrated-Gradients attribution of one URL/HTML statistic. */
export interface XaiFeature { node?: string; feature: string; value?: number; ig: number; direction: Direction }
/** Integrated-Gradients attribution of a span of the host, path or HTML text (text is untrusted page content). */
export interface XaiTextRegion { part: string; text: string; ig: number; direction: Direction }
/** A readable sign (Vietnamese title from the backend), measured by Shapley over the named signs. */
export interface XaiSign {
  code: string
  side: 'risk' | 'trust'
  title: string
  effect: number
  probabilityWithout?: number
  used: boolean
  pieces: { kind: string; text: string }[]
}
export interface GradCell { box: [number, number, number, number]; strength: number }
export interface ModelXai {
  label?: Prediction
  probability?: number
  threshold?: number
  mode?: string
  decision?: XaiDecision
  nodes: XaiTerm[]
  relations: XaiTerm[]
  topFeatures: XaiFeature[]
  textRegions: XaiTextRegion[]
  signs: XaiSign[]
  probabilityWithoutSigns?: number
  gradcam: { phishing: GradCell[]; benign: GradCell[] }
  igQualityOk?: boolean
  elapsedMs?: number
}
/** Fields the backend sends even without XAI (v6–v8). */
export interface ScreenshotEffect { adjustment: number; cap: number; changedLabel: boolean; imageOnlyProbability?: number; imageOnlyThreshold?: number }
export type XaiState = { status: 'OK'; xai: ModelXai } | { status: 'UNAVAILABLE'; reason?: string }

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}
function text(value: unknown, limit = 300): string | undefined {
  return typeof value === 'string' ? value.trim().slice(0, limit) || undefined : undefined
}
function list(value: unknown, limit: number): unknown[] { return Array.isArray(value) ? value.slice(0, limit) : [] }
function finite(value: unknown): number | undefined { return typeof value === 'number' && Number.isFinite(value) ? value : undefined }
function probability(value: unknown): number | undefined {
  const number = finite(value)
  return number !== undefined && number >= 0 && number <= 1 ? number : undefined
}
function label(value: unknown): Prediction | undefined {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return v === 'phishing' ? 'PHISHING' : v === 'benign' ? 'BENIGN' : undefined
}
function direction(value: unknown, score: number): Direction {
  if (value === 'toward_phishing') return 'phishing'
  if (value === 'toward_benign') return 'benign'
  return score > 1e-7 ? 'phishing' : score < -1e-7 ? 'benign' : 'neutral'
}

function decision(raw: unknown): XaiDecision | undefined {
  const d = object(raw)
  const textProbability = probability(d?.text_probability), textThreshold = probability(d?.text_threshold), textLabel = label(d?.text_label)
  if (!d || textProbability === undefined || textThreshold === undefined || !textLabel) return undefined
  const cap = finite(d.visual_cap_logit)
  return {
    textMode: d.text_mode === 'url' || d.text_mode === 'url_html' ? d.text_mode : undefined,
    textProbability, textThreshold, textLabel,
    finalProbability: probability(d.final_probability), finalThreshold: probability(d.final_threshold), finalLabel: label(d.final_label),
    screenshotChanged: d.screenshot_changed_decision === true,
    visualAdjustment: cap ? finite(d.visual_adjustment_logit) : undefined, visualCap: cap || undefined,
    visualSaturation: cap ? probability(d.visual_saturation) : undefined,
    imageShare: probability(d.image_share_of_vote),
    imageOnlyProbability: probability(d.image_only_probability), imageOnlyThreshold: probability(d.image_only_threshold),
  }
}
function term(nameKey: 'node' | 'relation', withoutKey: string) {
  return (raw: unknown): XaiTerm[] => {
    const d = object(raw)
    const name = text(d?.[nameKey], 40), shapley = finite(d?.shapley)
    if (!name || shapley === undefined) return []
    return [{ name, shapley, probabilityWithout: probability(d?.[withoutKey]), direction: direction(d?.direction, shapley) }]
  }
}
function feature(raw: unknown): XaiFeature[] {
  const d = object(raw)
  const name = text(d?.feature, 80), ig = finite(d?.ig)
  if (!name || ig === undefined) return []
  return [{ node: text(d?.node, 20), feature: name, value: finite(d?.value), ig, direction: direction(d?.direction, ig) }]
}
/** The backend cuts page text at byte offsets, which can split a multi-byte character into U+FFFD at the edges. */
function cleanSnippet(value: unknown): string | undefined {
  return text(value, 300)?.replace(/^�+|�+$/g, '').replace(/�+/g, '…').trim() || undefined
}
function region(raw: unknown): XaiTextRegion[] {
  const d = object(raw)
  const snippet = cleanSnippet(d?.text), ig = finite(d?.ig)
  if (!snippet || ig === undefined) return []
  return [{ part: text(d?.part, 20) ?? 'text', text: snippet, ig, direction: direction(d?.direction, ig) }]
}
function sign(raw: unknown): XaiSign[] {
  const d = object(raw)
  const code = text(d?.code, 40), title = text(d?.title, 200), effect = finite(d?.effect)
  if (!code || !title || effect === undefined) return []
  const pieces = list(d?.pieces, 3).flatMap((p) => {
    const piece = object(p), body = text(piece?.text, 300)
    return body ? [{ kind: text(piece?.kind, 20) ?? 'text', text: body }] : []
  })
  return [{ code, side: d?.side === 'trust' ? 'trust' : 'risk', title, effect, probabilityWithout: probability(d?.probability_without), used: d?.used === true, pieces }]
}
function cells(raw: unknown): GradCell[] {
  return list(object(raw)?.top_cells, 5).flatMap((c) => {
    const cell = object(c)
    const box = list(cell?.bbox_xyxy_normalized_viewport, 4).map(probability)
    const strength = probability(cell?.relative_activation)
    if (box.length !== 4 || box.some((v) => v === undefined) || strength === undefined) return []
    const [x1, y1, x2, y2] = box as number[]
    return x2 > x1 && y2 > y1 ? [{ box: [x1, y1, x2, y2] as [number, number, number, number], strength }] : []
  })
}

export function adaptXai(raw: unknown): XaiState | undefined {
  const d = object(raw)
  if (!d) return undefined
  if (d.status !== 'OK') return { status: 'UNAVAILABLE', reason: text(d.error, 200) ?? text(d.status, 40) }
  const prediction = object(d.prediction)
  const signs = object(d.signs)
  const gradcam = object(d.gradcam)
  return {
    status: 'OK',
    xai: {
      label: label(prediction?.label), probability: probability(prediction?.probability), threshold: probability(prediction?.threshold),
      mode: text(prediction?.mode, 20),
      decision: decision(d.decision),
      nodes: list(d.nodes, 8).flatMap(term('node', 'probability_without_node')),
      relations: list(d.relations, 12).flatMap(term('relation', 'probability_without_relation')),
      topFeatures: list(d.top_features, 12).flatMap(feature),
      textRegions: list(d.top_text_regions, 8).flatMap(region),
      signs: signs?.status === 'OK' ? list(signs.signs, 12).flatMap(sign) : [],
      probabilityWithoutSigns: signs?.status === 'OK' ? probability(signs.probability_without_signs) : undefined,
      gradcam: { phishing: cells(gradcam?.phishing), benign: cells(gradcam?.benign) },
      igQualityOk: typeof d.ig_quality_ok === 'boolean' ? d.ig_quality_ok : undefined,
      elapsedMs: finite(d.elapsed_ms),
    },
  }
}

export function adaptScreenshotEffect(raw: unknown): ScreenshotEffect | undefined {
  const d = object(raw)
  const adjustment = finite(d?.adjustment_logit), cap = finite(d?.cap_logit)
  if (!d || adjustment === undefined || cap === undefined) return undefined
  return { adjustment, cap, changedLabel: d.changed_label === true,
    imageOnlyProbability: probability(d.image_only_probability), imageOnlyThreshold: probability(d.image_only_threshold) }
}
