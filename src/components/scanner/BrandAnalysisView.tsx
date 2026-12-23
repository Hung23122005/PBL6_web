import * as React from 'react'
import { Building2, Database, ExternalLink, LoaderCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAdmin } from '../../services/admin'
import { BRAND_STATUS_LABELS, type BkbCheck, type BrandAnalysis, type BrandLogo } from '../../utils/brand'

const descriptions = {
  OFFICIAL_DOMAIN: 'The scanned domain matches the official domains reported for this brand.',
  SUSPECTED_IMPERSONATION: 'Brand evidence suggests possible impersonation. Review the official domains and sources below.',
  BRAND_IDENTIFIED: 'A brand was identified. This alone does not confirm that the scanned website is official.',
  UNKNOWN: 'No brand could be identified from the available evidence.',
  UNAVAILABLE: 'Brand lookup could not complete. The model prediction remains available.',
}
/**
 * Tries the lookup's logos one after another, the ones whose image the lookup downloaded first. A link it could not
 * check, or a site that is gone (a scan opened from History keeps only the links), then shows the next logo, not none.
 */
function BrandLogoView({ logos, name }: { logos: BrandLogo[]; name?: string }) {
  const [failed, setFailed] = React.useState<ReadonlySet<string>>(() => new Set())
  const ordered = [...logos.filter((logo) => logo.verified), ...logos.filter((logo) => !logo.verified)]
  const sources = [...new Set(ordered.flatMap((logo) => [logo.dataUri, logo.url].filter((item): item is string => Boolean(item))))]
  const source = sources.find((item) => !failed.has(item))
  return <div className="brand-logo">{source
    ? <img key={source} src={source} alt={name ? name + ' logo reported by the lookup service' : 'Reported brand logo'} referrerPolicy="no-referrer" onError={() => setFailed((old) => new Set(old).add(source))} />
    : <Building2 size={26} aria-label="Brand logo unavailable" />}</div>
}
const matchedBy = { chatgpt: 'chosen by the lookup service', domain: 'same official domain', name: 'same name' }
/** Whether the identified brand is in the backend's Brand Knowledge Base (BKB). */
function BkbCheckView({ bkb }: { bkb: BkbCheck }) {
  const admin = useAdmin()
  if (bkb.status === 'UNKNOWN') return null
  if (bkb.status === 'NOT_IN_BKB') return <div className="brand-bkb brand-bkb-new"><Database size={16} /><div><strong>Not in the BKB yet</strong><p>This brand was sent for review; {admin ? <Link to="/admin/bkb">open BKB Review</Link> : 'an admin'} can add it to the knowledge base.</p></div></div>
  return <div className="brand-bkb brand-bkb-known"><Database size={16} /><div><strong>In the BKB: {bkb.brandName}</strong>{bkb.brandId && <code>{bkb.brandId}</code>}
    <p>{bkb.matchedBy ? `Matched by ${matchedBy[bkb.matchedBy]}. ` : ''}{bkb.domainInBkb === true ? "The scanned domain is one of this brand's domains in the BKB." : bkb.domainInBkb === false ? "The scanned domain is not among this brand's domains in the BKB." : ''}</p></div></div>
}
export function BrandAnalysisView({ analysis, pending = false }: { analysis?: BrandAnalysis; pending?: boolean }) {
  const status = analysis?.status
  return <section className={`panel brand-analysis brand-tone-${status === 'OFFICIAL_DOMAIN' ? 'official' : status === 'SUSPECTED_IMPERSONATION' ? 'suspected' : 'neutral'}`} aria-label="Brand identification" aria-busy={!analysis && pending}>
    <div className="brand-heading"><BrandLogoView key={analysis?.registeredDomain ?? analysis?.brandName ?? 'empty'} logos={analysis?.logos ?? []} name={analysis?.brandName} /><div><span className="eyebrow">BRAND IDENTIFICATION</span><h3>{analysis?.brandName ?? (pending ? 'Checking brand evidence' : 'Brand lookup')}</h3>{analysis?.organization && <p className="brand-organization">{analysis.organization}</p>}</div></div>
    {!analysis ? <p className="brand-empty">{pending ? <><LoaderCircle size={15} className="spin" /> Waiting for brand lookup. The model result is already shown above.</> : 'No brand information was returned for this scan.'}</p> : <>
      <div className="brand-badges"><span className="brand-status">{BRAND_STATUS_LABELS[analysis.status]}</span>{analysis.confidence && <span className="brand-confidence">Lookup confidence: {analysis.confidence}</span>}</div>
      <p>{descriptions[analysis.status]}</p>
      {analysis.bkb && <BkbCheckView bkb={analysis.bkb} />}
      {analysis.description && <p>{analysis.description}</p>}
      <dl className="brand-facts">{analysis.registeredDomain && <div><dt>Scanned registered domain</dt><dd>{analysis.registeredDomain}</dd></div>}{analysis.domainInOfficialList !== undefined && <div><dt>Matches official domain list</dt><dd>{analysis.domainInOfficialList ? 'Yes' : 'No'}</dd></div>}{analysis.isOfficialSite !== undefined && <div><dt>Lookup service considers site official</dt><dd>{analysis.isOfficialSite ? 'Yes' : 'No'}</dd></div>}</dl>
      {analysis.aliases.length > 0 && <div className="brand-group"><h4>Also known as</h4><div className="brand-chips">{analysis.aliases.map(alias => <span key={alias}>{alias}</span>)}</div></div>}
      {analysis.officialDomains.length > 0 && <div className="brand-group"><h4>Reported official domains</h4><div className="brand-chips">{analysis.officialDomains.map((domain, index) => <span key={domain + index}>{domain}</span>)}</div></div>}
      {analysis.reasoning && <div className="brand-group"><h4>Lookup reasoning</h4><p className="brand-reasoning">{analysis.reasoning}</p></div>}
      {analysis.sources.length > 0 && <details className="brand-evidence"><summary>Verification sources ({analysis.sources.length})</summary><div className="brand-sources">{analysis.sources.map((url, index) => <a key={url + index} href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><span>{url}</span><ExternalLink size={13} /></a>)}</div></details>}
    </>}
    <p className="microcopy">External brand evidence is separate from the U-PIG prediction.</p>
  </section>
}
