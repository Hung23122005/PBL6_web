// Brand Knowledge Base (BKB) kept by the U-PIG backend: brands the lookup found that are not in the BKB yet
// wait here as proposals; a reviewer approves (the backend writes the brand folder) or rejects them.
import { API_URL } from './api'
import { ADMIN_HEADER, adminSession, signOut } from './admin'

export type ProposalState = 'PENDING' | 'APPROVED' | 'REJECTED'
export interface BkbStats { available: boolean; brands: number; pending: number; error?: string }
export interface BkbBrand { brandId: string; name: string; aliases: string[]; domains: string[]; reason?: string; logos?: number }
export interface DomainEvidence { hostname: string; role?: string; source?: string; platform?: string }
export interface BkbBrandDetail {
  brandId: string; name: string; folder?: string; aliases: string[]; domains: string[]; directDomains: string[]; websites: string[]; qids: string[]
  groupPolicy?: string; sourceVersion?: string; evidence: DomainEvidence[]; logos: { format?: string; quality?: string; source?: string }[]
}
export interface ProposalLogo { file: string; bytes: number; sourceUrl?: string }
export interface Observation { url: string; registeredDomain?: string; at?: string; prediction?: string }
export interface BkbProposal {
  id: string; status: ProposalState; createdAt?: string; name: string; organization?: string; description?: string
  aliases: string[]; domains: string[]; websites: string[]; qid?: string; confidence?: string; reasoning?: string
  sources: string[]; logos: ProposalLogo[]; logoUrls: string[]; observed: Observation[]; nearest: BkbBrand[]
  review?: { decision: string; at?: string; note?: string; brandId?: string; folder?: string; logos?: string[] }
}
export interface ApproveEdits { name: string; aliases: string[]; domains: string[]; websites: string[]; qid: string; logos: string[]; note: string; force: boolean }
/** The BKB already has a brand with the same name or domain: the reviewer decides whether to add it anyway. */
export class BkbConflict extends Error {
  conflicts: BkbBrand[]
  constructor(message: string, conflicts: BkbBrand[]) { super(message); this.conflicts = conflicts }
}

type Raw = Record<string, unknown>
const obj = (value: unknown): Raw | undefined => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Raw : undefined
const str = (value: unknown, limit = 2048): string | undefined => typeof value === 'string' && value.trim() ? value.trim().slice(0, limit) : undefined
const list = (value: unknown, limit = 60): string[] => Array.isArray(value) ? value.slice(0, limit).flatMap((item) => str(item) ?? []) : []
/** Only plain http(s) links are ever shown as links. */
export function httpLink(value: unknown): string | undefined {
  const text = str(value)
  if (!text) return undefined
  try { const url = new URL(text); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined } catch { return undefined }
}

async function call(path: string, init?: RequestInit): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(adminSession() ? { [ADMIN_HEADER]: adminSession()!.token } : {}) }, signal: AbortSignal.timeout(30000) })
  } catch { throw new Error('Cannot connect to the backend.') }
  const body = await response.json().catch(() => null) as unknown
  if (response.ok) return body
  // The admin token expired or the backend restarted: back to the sign-in page.
  if (response.status === 401 && obj(body)?.detail === 'Admin sign-in required') { signOut(); throw new Error('Your admin session ended. Sign in again.') }
  if ([401, 403].includes(response.status)) throw new Error('Backend authentication failed. Check the server API key configuration.')
  const detail = obj(body)?.detail
  const message = str(detail) ?? str(obj(detail)?.message) ?? (Array.isArray(detail) ? detail.map((item) => str(obj(item)?.msg)).filter(Boolean).join('; ') : '') ?? ''
  const conflicts = obj(detail)?.conflicts
  if (response.status === 409 && Array.isArray(conflicts)) throw new BkbConflict(message || 'The BKB already has this brand.', conflicts.flatMap((item) => brand(item)))
  throw new Error(message || `Backend returned HTTP ${response.status}.`)
}

function brand(raw: unknown, many = 8): BkbBrand[] {
  const data = obj(raw)
  const brandId = str(data?.brand_id, 64), name = str(data?.name, 200)
  if (!data || !brandId || !name) return []
  return [{ brandId, name, aliases: list(data.aliases, many), domains: list(data.domains, many), reason: str(data.reason, 20), logos: typeof data.logos === 'number' ? data.logos : undefined }]
}
function proposal(raw: unknown): BkbProposal[] {
  const data = obj(raw)
  const id = str(data?.id, 40), name = str(data?.lookup_name, 200), status = str(data?.status, 10)
  if (!data || !id || !/^[0-9]{8}_[0-9]{6}_[0-9a-f]{6}$/.test(id) || !name || !['PENDING', 'APPROVED', 'REJECTED'].includes(status ?? '')) return []
  const review = obj(data.review)
  return [{
    id, name, status: status as ProposalState, createdAt: str(data.created_at, 40), organization: str(data.organization, 300), description: str(data.description),
    aliases: list(data.aliases), domains: list(data.all_legitimate_domains, 30), websites: list(data.official_websites, 10), qid: str(data.wikidata_qid, 13),
    confidence: str(data.confidence, 10), reasoning: str(data.reasoning), sources: list(data.sources, 20).flatMap((item) => httpLink(item) ?? []),
    logos: (Array.isArray(data.logos) ? data.logos : []).flatMap((item): ProposalLogo[] => {
      const file = str(obj(item)?.file, 80)
      return file && /^[0-9a-f]{64}\.[a-z]{3,4}$/.test(file) ? [{ file, bytes: Number(obj(item)?.bytes) || 0, sourceUrl: httpLink(obj(item)?.source_url) }] : []
    }),
    logoUrls: list(data.logo_urls, 5).flatMap((item) => httpLink(item) ?? []),
    observed: (Array.isArray(data.observed) ? data.observed : []).flatMap((item): Observation[] => {
      const url = str(obj(item)?.url)
      return url ? [{ url, registeredDomain: str(obj(item)?.registered_domain, 253), at: str(obj(item)?.at, 40), prediction: str(obj(item)?.prediction, 20) }] : []
    }),
    nearest: (Array.isArray(data.nearest_bkb) ? data.nearest_bkb : []).flatMap((item) => brand(item)),
    review: review ? { decision: str(review.decision, 10) ?? '', at: str(review.at, 40), note: str(review.note, 500), brandId: str(review.brand_id, 64), folder: str(review.folder, 200), logos: Array.isArray(review.logos) ? list(review.logos, 10) : undefined } : undefined,
  }]
}

export async function getBkbStats(): Promise<BkbStats> {
  const data = obj(await call('/api/v1/bkb'))
  return { available: data?.available === true, brands: Number(data?.brands) || 0, pending: Number(data?.pending_proposals) || 0, error: str(data?.error, 300) }
}
export async function listProposals(state: ProposalState): Promise<BkbProposal[]> {
  const data = obj(await call(`/api/v1/bkb/proposals?state=${state}`))
  return (Array.isArray(data?.proposals) ? data.proposals : []).flatMap(proposal)
}
export async function searchBkb(query: string): Promise<BkbBrand[]> {
  const data = obj(await call(`/api/v1/bkb/brands?limit=12&q=${encodeURIComponent(query)}`))
  return (Array.isArray(data?.brands) ? data.brands : []).flatMap((item) => brand(item))
}
/** One page of the whole BKB, or of a search in it (name, alias or domain). */
export async function browseBkb(query: string, offset: number, limit: number): Promise<{ total: number; brands: BkbBrand[] }> {
  const data = obj(await call(`/api/v1/bkb/library?offset=${offset}&limit=${limit}&q=${encodeURIComponent(query)}`))
  return { total: Number(data?.total) || 0, brands: (Array.isArray(data?.brands) ? data.brands : []).flatMap((item) => brand(item, 40)) }
}
/** Everything the BKB keeps about one brand (its brand.json). */
export async function getBkbBrand(brandId: string): Promise<BkbBrandDetail> {
  const data = obj(await call(`/api/v1/bkb/brands/${encodeURIComponent(brandId)}`)) ?? {}
  return {
    brandId: str(data.lookup_brand_id, 64) ?? brandId, name: str(data.lookup_name, 200) ?? brandId, folder: str(data.folder, 200),
    aliases: list(data.aliases, 200), domains: list(data.all_legitimate_domains, 200), directDomains: list(data.direct_domains, 200),
    websites: list(data.official_websites, 20).flatMap((item) => httpLink(item) ?? []), qids: list(data.member_qids, 20).filter((qid) => /^Q[1-9][0-9]{0,11}$/.test(qid)),
    groupPolicy: str(data.group_policy, 40), sourceVersion: str(data.source_version, 40),
    evidence: (Array.isArray(data.domain_evidence) ? data.domain_evidence.slice(0, 200) : []).flatMap((item): DomainEvidence[] => {
      const hostname = str(obj(item)?.hostname, 253)
      return hostname ? [{ hostname, role: str(obj(item)?.role, 40), source: str(obj(item)?.source_kind, 40), platform: str(obj(item)?.platform, 60) }] : []
    }),
    logos: (Array.isArray(data.logos) ? data.logos.slice(0, 200) : []).map((item) => ({ format: str(obj(item)?.detected_format, 12), quality: str(obj(item)?.quality_class, 30), source: str(obj(item)?.source_name, 40) })),
  }
}
/** Adds the brand to the BKB. Throws BkbConflict when the BKB already has the name or a domain (retry with force). */
export async function approveProposal(id: string, edits: ApproveEdits): Promise<{ brandId: string; folder: string; name: string }> {
  const body = { lookup_name: edits.name, aliases: edits.aliases, all_legitimate_domains: edits.domains, official_websites: edits.websites,
    wikidata_qid: edits.qid || null, logos: edits.logos, note: edits.note || null, force: edits.force }
  const added = obj(obj(await call(`/api/v1/bkb/proposals/${id}/approve`, { method: 'POST', body: JSON.stringify(body) }))?.brand)
  return { brandId: str(added?.lookup_brand_id, 64) ?? '', folder: str(added?.folder, 200) ?? '', name: str(added?.lookup_name, 200) ?? edits.name }
}
export async function rejectProposal(id: string, reason: string): Promise<void> {
  await call(`/api/v1/bkb/proposals/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason: reason || null }) })
}
export const proposalLogoUrl = (id: string, file: string) => `${API_URL}/api/v1/bkb/proposals/${id}/logos/${file}`
export const brandLogoUrl = (brandId: string, index = 0) => `${API_URL}/api/v1/bkb/brands/${encodeURIComponent(brandId)}/logos/${index}`
