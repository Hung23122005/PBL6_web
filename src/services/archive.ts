import { adaptBrandAnalysis, type BrandAnalysis } from '../utils/brand'
import { API_URL } from './api'
import { adaptExplanation, isScanId, type UserExplanation } from './explanation'

/** What a saved scan gets back from its copy in Google Drive: the brand with its logo images, the screenshot, the explanation. */
export interface ArchivedScan { brandAnalysis?: BrandAnalysis; screenshotUrl?: string; explanation?: UserExplanation }

/**
 * Browser history keeps no images, and the backend forgets a scan after an hour; its Drive copy has both.
 * The backend reads it for us (GET /api/v1/scans/{id}/archive, a few seconds). Undefined: no copy can be read.
 */
export async function getArchivedScan(scanId: string, signal?: AbortSignal): Promise<ArchivedScan | undefined> {
  if (!API_URL || !isScanId(scanId)) return undefined
  try {
    const response = await fetch(`${API_URL}/api/v1/scans/${scanId}/archive`, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90000)]) : AbortSignal.timeout(90000) })
    if (!response.ok) return undefined
    const data = await response.json() as { scan_id?: unknown; result?: { brand_analysis?: unknown }; explanation?: unknown; screenshot?: unknown } | null
    if (!data || data.scan_id !== scanId || !data.result || typeof data.result !== 'object') return undefined
    const shot = typeof data.screenshot === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data.screenshot) ? data.screenshot : undefined
    const explanation = adaptExplanation(data.explanation)
    return {
      brandAnalysis: adaptBrandAnalysis(data.result.brand_analysis), screenshotUrl: shot,
      // The copy is written once the sources are settled: nothing more will arrive for it.
      explanation: explanation && explanation.sourcesStatus === 'pending' ? { ...explanation, sourcesStatus: 'unavailable' } : explanation,
    }
  } catch { return undefined }
}
