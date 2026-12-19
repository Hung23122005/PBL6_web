import { useEffect, useState, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, Database, ExternalLink, LoaderCircle, Search, X } from 'lucide-react'
import { EmptyState } from '../components/ui/Shared'
import { brandLogoUrl, browseBkb, getBkbBrand, type BkbBrand, type BkbBrandDetail } from '../services/bkb'

const PAGE = 24
const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.'
const words = (value?: string) => value ? value.toLowerCase().replaceAll('_', ' ') : undefined

function Logo({ brandId, index, alt }: { brandId: string; index: number; alt: string }) {
  const [failed, setFailed] = useState(false)
  return failed ? <span className="lib-nologo"><Database size={18} /></span> : <img src={brandLogoUrl(brandId, index)} alt={alt} loading="lazy" onError={() => setFailed(true)} />
}

/** Everything the BKB keeps about one brand: every logo, every alias and domain, and where the domains come from. */
function BrandDetail({ brandId }: { brandId: string }) {
  const [state, setState] = useState<{ id: string; brand?: BkbBrandDetail; error?: string }>()
  useEffect(() => {
    let live = true
    void getBkbBrand(brandId).then((brand) => { if (live) setState({ id: brandId, brand }) }, (caught: unknown) => { if (live) setState({ id: brandId, error: message(caught) }) })
    return () => { live = false }
  }, [brandId])
  const current = state?.id === brandId ? state : undefined
  if (!current) return <section className="panel bkb-editor"><p className="brand-empty"><LoaderCircle size={15} className="spin" /> Loading brand…</p></section>
  if (!current.brand) return <section className="panel bkb-editor"><div className="bkb-error" role="alert"><p>{current.error}</p></div></section>
  const brand = current.brand
  return <section className="panel bkb-editor" aria-label={`BKB brand ${brand.name}`}>
    <div className="bkb-editor-head"><div><span className="eyebrow">BKB BRAND</span><h2>{brand.name}</h2><p><code>{brand.brandId}</code></p></div><span className="bkb-state bkb-state-approved">IN BKB</span></div>

    <h3>Logos <small>{brand.logos.length} stored</small></h3>
    {brand.logos.length ? <div className="bkb-logos lib-logos">{brand.logos.map((logo, index) => <figure key={index}>
      <Logo brandId={brand.brandId} index={index} alt={`Logo ${index + 1} of ${brand.name}`} />
      <figcaption>#{index + 1}{logo.format && ` · ${logo.format}`}{logo.quality && ` · ${words(logo.quality)}`}</figcaption>
    </figure>)}</div> : <p className="microcopy">The BKB has no logo for this brand.</p>}

    <h3>Aliases <small>{brand.aliases.length}</small></h3>
    {brand.aliases.length ? <div className="lib-chips">{brand.aliases.map((alias) => <span key={alias}>{alias}</span>)}</div> : <p className="microcopy">No alias recorded.</p>}

    <h3>Legitimate domains <small>{brand.domains.length}</small></h3>
    {brand.domains.length ? <div className="lib-chips">{brand.domains.map((domain) => <span key={domain} className={brand.directDomains.includes(domain) ? 'direct' : ''}>{domain}</span>)}</div> : <p className="microcopy">No domain recorded.</p>}
    {brand.domains.some((domain) => !brand.directDomains.includes(domain)) && <p className="microcopy">Highlighted domains are the brand's own; the others come from its group.</p>}

    <h3>More</h3>
    <dl className="brand-facts">
      {brand.websites.length > 0 && <div><dt>Official websites</dt><dd>{brand.websites.map((url) => <a key={url} className="lib-link" href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{url} <ExternalLink size={11} /></a>)}</dd></div>}
      {brand.qids.length > 0 && <div><dt>Wikidata</dt><dd>{brand.qids.map((qid) => <a key={qid} className="lib-link" href={`https://www.wikidata.org/wiki/${qid}`} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{qid} <ExternalLink size={11} /></a>)}</dd></div>}
      {brand.groupPolicy && <div><dt>Group policy</dt><dd>{words(brand.groupPolicy)}</dd></div>}
      {brand.sourceVersion && <div><dt>BKB version</dt><dd>{brand.sourceVersion}</dd></div>}
      {brand.folder && <div><dt>Folder</dt><dd><code>brands/{brand.folder}</code></dd></div>}
    </dl>
    {brand.evidence.length > 0 && <details className="brand-evidence"><summary>Where the domains come from ({brand.evidence.length})</summary>
      <table className="lib-table"><thead><tr><th>Domain</th><th>Role</th><th>Source</th></tr></thead><tbody>{brand.evidence.map((row, index) => <tr key={index}><td>{row.hostname}</td><td>{words(row.role) ?? '—'}{row.platform && ` (${row.platform})`}</td><td>{words(row.source) ?? '—'}</td></tr>)}</tbody></table></details>}
  </section>
}

/** Admin page: the whole Brand Knowledge Base, page by page, with a search over names, aliases and domains. */
export function BkbLibrary() {
  const [input, setInput] = useState('')
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState<{ key: string; total: number; brands: BkbBrand[] }>()
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<string>()
  const key = `${query}\n${offset}`
  useEffect(() => {
    let live = true
    void browseBkb(query, offset, PAGE).then((next) => {
      if (!live) return
      setPage({ key: `${query}\n${offset}`, ...next }); setError('')
      setSelected((old) => next.brands.some((brand) => brand.brandId === old) ? old : next.brands[0]?.brandId)
    }, (caught: unknown) => { if (live) { setPage({ key: `${query}\n${offset}`, total: 0, brands: [] }); setError(message(caught)) } })
    return () => { live = false }
  }, [query, offset])
  const loading = page?.key !== key
  const search = (event: FormEvent) => { event.preventDefault(); setOffset(0); setQuery(input.trim()) }
  const clear = () => { setInput(''); setOffset(0); setQuery('') }
  const total = page?.total ?? 0
  return <div>
    <div className="page-intro"><div><span className="eyebrow"><span className="eyebrow-line" /> BRAND KNOWLEDGE BASE</span><h1>BKB Library</h1><p>Every brand stored in the BKB: its logos, aliases and legitimate domains. Search by name, alias or domain.</p></div>
      <div className="intro-chip"><Database size={15} /> {page && !loading ? `${total.toLocaleString('en-US')} ${query ? 'MATCHING' : 'BRANDS'}` : 'LOADING'}</div></div>
    {error && <div className="bkb-error" role="alert"><p>{error}</p></div>}
    <div className="bkb-layout">
      <section className="panel bkb-list lib-list" aria-label="Brands">
        <form className="bkb-search lib-search" onSubmit={search}><div className="search-field"><Search size={16} /><input aria-label="Search the BKB" placeholder="Name, alias or domain…" value={input} onChange={(event) => setInput(event.target.value)} maxLength={200} />
          {(input || query) && <button type="button" className="lib-clear" aria-label="Clear search" onClick={clear}><X size={15} /></button>}</div></form>
        {!page ? <p className="brand-empty"><LoaderCircle size={15} className="spin" /> Loading brands…</p>
          : page.brands.length ? <ul className={loading ? 'lib-loading' : ''}>{page.brands.map((brand) => <li key={brand.brandId}><button className={`lib-row${brand.brandId === selected ? ' active' : ''}`} onClick={() => setSelected(brand.brandId)}>
            {brand.logos ? <Logo brandId={brand.brandId} index={0} alt="" /> : <span className="lib-nologo"><Database size={18} /></span>}
            <span><strong>{brand.name}</strong><small>{brand.domains.slice(0, 3).join(' · ') || 'no domain'}</small><small>{brand.logos ?? 0} {brand.logos === 1 ? 'logo' : 'logos'} · {brand.aliases.length} {brand.aliases.length === 1 ? 'alias' : 'aliases'}</small></span></button></li>)}</ul>
            : <EmptyState icon={<Database size={25} />} title="No brand found" description={query ? 'No brand in the BKB has this name, alias or domain.' : 'The BKB is empty or not loaded.'} />}
        {total > 0 && <div className="lib-pager"><button className="button secondary" disabled={loading || offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}><ChevronLeft size={15} /> Previous</button>
          <span>{(offset + 1).toLocaleString('en-US')}–{Math.min(offset + PAGE, total).toLocaleString('en-US')} of {total.toLocaleString('en-US')}</span>
          <button className="button secondary" disabled={loading || offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Next <ChevronRight size={15} /></button></div>}
      </section>
      {selected ? <BrandDetail key={selected} brandId={selected} /> : <section className="panel bkb-editor bkb-editor-empty"><p>{page ? 'Select a brand to see its logos and details.' : ''}</p></section>}
    </div>
  </div>
}
