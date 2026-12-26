import type { UserExplanation } from '../services/explanation'
import type { BrandAnalysis } from '../utils/brand'
import type { ScreenshotEffect, XaiState } from '../utils/xai'
export type Prediction = 'PHISHING' | 'BENIGN'
export type InferenceMode = 'URL-only' | 'URL + HTML' | 'URL + Image' | 'Full'
export interface ModeAnalysis { mode: InferenceMode; available: boolean; prediction?: Prediction; phishingProbability?: number }
export interface ScanResult {
  id: string; url: string; domain: string; scannedAt: string; prediction: Prediction
  phishingProbability?: number; modelName: string; inferenceMode: string
  httpStatus?: number; crawlStatus?: string; crawlError?: string; screenshotUrl?: string
  htmlStatus?: string; screenshotStatus?: string; warning?: string; threshold?: number; finalUrl?: string
  modes: ModeAnalysis[]; groundTruth?: Prediction
  brandAnalysis?: BrandAnalysis
  /** URL(+HTML) score before the screenshot, and how much the screenshot moved it (v6–v8 backends). */
  textProbability?: number; textThreshold?: number; screenshotEffect?: ScreenshotEffect
  /** Backend `xai`: decision, readable signs, Shapley, Integrated Gradients, Grad-CAM cells. */
  xai?: XaiState
  /** Backend path of the Vietnamese explanation for normal users; and the explanation once it was fetched. */
  explanationUrl?: string; userExplanation?: UserExplanation
}
export interface ModelMetric { model: string; accuracy?: number; precision?: number; recall?: number; f1?: number; source?: string }
export interface ModelInfo { name: string; available: boolean; version?: string; metrics?: ModelMetric }
