import { useEffect, useState, type FormEvent } from 'react'
import { Check, Database, ExternalLink, LoaderCircle, RefreshCw, Search, X } from 'lucide-react'
import { EmptyState } from '../components/ui/Shared'
import { approveProposal, BkbConflict, brandLogoUrl, getBkbStats, listProposals, proposalLogoUrl, rejectProposal, searchBkb,
  type BkbBrand, type BkbProposal, type BkbStats, type ProposalState } from '../services/bkb'
import { formatDate } from '../utils/format'

const lines = (text: string) => [...new Set(text.split(/[\n,]/).map((item) => item.trim()).filter(Boolean))]
const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.'

function BrandRow({ brand }: { brand: BkbBrand }) {
  const [noLogo, setNoLogo] = useState(false)
  return <li className="bkb-brand-row">
    {brand.logos !== 0 && !noLogo ? <img src={brandLogoUrl(brand.brandId)} alt="" onError={() => setNoLogo(true)} /> : <span className="bkb-brand-nologo"><Database size={15} /></span>}
    <div><strong>{brand.name}</strong> <code>{brand.brandId}</code>{brand.reason && <span className="bkb-tag">same {brand.reason}</span>}
      <small>{[...brand.domains.slice(0, 4), ...brand.aliases.slice(0, 4)].join(' · ') || 'No domains or aliases recorded'}</small></div>
  </li>
}

/** One proposal: the reviewer corrects the fields, picks the logos, then adds the brand to the BKB or rejects it. */
function ProposalEditor({ proposal, onDone }: { proposal: BkbProposal; onDone: (notice: string) => void }) {
  const [name, setName] = useState(proposal.name)
  const [qid, setQid] = useState(proposal.qid ?? '')
  const [aliases, setAliases] = useState(proposal.aliases.join('\n'))
  const [domains, setDomains] = useState(proposal.domains.join('\n'))
  const [websites, setWebsites] = useState(proposal.websites.join('\n'))
  const [logos, setLogos] = useState(() => new Set(proposal.review?.logos ?? proposal.logos.map((logo) => logo.file)))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [conflicts, setConflicts] = useState<BkbBrand[]>([])
  const pending = proposal.status === 'PENDING'
  const approve = async (force: boolean) => {
    setBusy(true); setError('')
    try {
      const added = await approveProposal(proposal.id, { name: name.trim(), aliases: lines(aliases), domains: lines(domains), websites: lines(websites), qid: qid.trim().toUpperCase(), logos: [...logos], note: note.trim(), force })
      onDone(`Added ${added.name} to the BKB as ${added.brandId} (brands/${added.folder}).`)
    } catch (caught) {
      setError(message(caught)); setConflicts(caught instanceof BkbConflict ? caught.conflicts : [])
    } finally { setBusy(false) }
  }
  const reject = async () => {
    setBusy(true); setError('')
    try { await rejectProposal(proposal.id, note.trim()); onDone(`Rejected the proposal for ${proposal.name}.`) }
    catch (caught) { setError(message(caught)) } finally { setBusy(false) }
  }
  const submit = (event: FormEvent) => { event.preventDefault(); void approve(false) }
  return <form className="panel bkb-editor" onSubmit={submit} aria-label={`Review ${proposal.name}`}>
    <div className="bkb-editor-head"><div><span className="eyebrow">PROPOSED BRAND</span><h2>{proposal.name}</h2>{proposal.organization && <p>{proposal.organization}</p>}</div><span className={`bkb-state bkb-state-${proposal.status.toLowerCase()}`}>{proposal.status}</span></div>
    {proposal.description && <p className="bkb-description">{proposal.description}</p>}
    {proposal.review && <p className="bkb-reviewed">{proposal.review.decision} {proposal.review.at && `on ${formatDate(proposal.review.at)}`}{proposal.review.brandId && <> as <code>{proposal.review.brandId}</code></>}{proposal.review.folder && <> in <code>brands/{proposal.review.folder}</code></>}{proposal.review.note && ` · ${proposal.review.note}`}</p>}

    <h3>Logos <small>{pending ? "tick the ones that really are this brand's logo" : proposal.status === 'APPROVED' ? 'ticked = added to the BKB' : ''}</small></h3>
    {proposal.logos.length ? <div className="bkb-logos">{proposal.logos.map((logo) => <label key={logo.file} className={logos.has(logo.file) ? 'selected' : ''}>
      <img src={proposalLogoUrl(proposal.id, logo.file)} alt={`Logo candidate for ${proposal.name}`} />
      <span><input type="checkbox" disabled={!pending} checked={logos.has(logo.file)} onChange={() => setLogos((old) => { const next = new Set(old); if (!next.delete(logo.file)) next.add(logo.file); return next })} /> {Math.max(1, Math.round(logo.bytes / 1024))} KB</span>
    </label>)}</div> : <p className="microcopy">The lookup service did not download any logo for this brand.</p>}
    {proposal.logoUrls.length > 0 && <p className="microcopy">Logo links the lookup could not download: {proposal.logoUrls.map((url) => <a key={url} href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{new URL(url).hostname} <ExternalLink size={11} /></a>)}</p>}

    <div className="bkb-fields">
      <label><span>Brand name</span><input value={name} onChange={(event) => setName(event.target.value)} disabled={!pending} required maxLength={200} /></label>
      <label><span>Wikidata ID <small>optional, e.g. Q483959</small></span><input value={qid} onChange={(event) => setQid(event.target.value)} disabled={!pending} pattern="[Qq][1-9][0-9]{0,11}" placeholder="Q…" /></label>
      <label><span>Aliases <small>one per line</small></span><textarea rows={5} value={aliases} onChange={(event) => setAliases(event.target.value)} disabled={!pending} /></label>
      <label><span>Legitimate domains <small>one per line, no http://</small></span><textarea rows={5} value={domains} onChange={(event) => setDomains(event.target.value)} disabled={!pending} /></label>
      <label className="bkb-wide"><span>Official websites <small>one per line, full https:// address</small></span><textarea rows={2} value={websites} onChange={(event) => setWebsites(event.target.value)} disabled={!pending} /></label>
    </div>

    <h3>Evidence</h3>
    <dl className="brand-facts">
      <div><dt>Seen on</dt><dd>{proposal.observed.map((seen) => <span key={seen.url} className="bkb-seen">{seen.url}{seen.prediction && <em className={seen.prediction === 'PHISHING' ? 'danger' : ''}>{seen.prediction}</em>}</span>)}</dd></div>
      {proposal.confidence && <div><dt>Lookup confidence</dt><dd>{proposal.confidence}</dd></div>}
      {proposal.createdAt && <div><dt>Proposed</dt><dd>{formatDate(proposal.createdAt)}</dd></div>}
    </dl>
    {proposal.reasoning && <p className="brand-reasoning">{proposal.reasoning}</p>}
    {proposal.sources.length > 0 && <details className="brand-evidence"><summary>Lookup sources ({proposal.sources.length})</summary><div className="brand-sources">{proposal.sources.map((url) => <a key={url} href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><span>{url}</span><ExternalLink size={13} /></a>)}</div></details>}
    {proposal.nearest.length > 0 && <div className="brand-group"><h4>BKB brands that looked similar when it was proposed</h4><ul className="bkb-brand-list">{proposal.nearest.map((brand) => <BrandRow key={brand.brandId} brand={brand} />)}</ul></div>}

    {error && <div className="bkb-error" role="alert"><p>{error}</p>
      {conflicts.length > 0 && <><ul className="bkb-brand-list">{conflicts.map((brand) => <BrandRow key={brand.brandId} brand={brand} />)}</ul>
        <p>If this is the same brand, reject the proposal. If it is a different brand, add it anyway.</p>
        <button type="button" className="button secondary" disabled={busy} onClick={() => void approve(true)}>Add as a separate brand anyway</button></>}</div>}
    {pending && <div className="bkb-actions">
      <input aria-label="Review note" placeholder="Note or reason (optional)" value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} />
      <button type="button" className="button danger-button" disabled={busy} onClick={() => void reject()}><X size={16} /> Reject</button>
      <button type="submit" className="button primary" disabled={busy || !name.trim()}>{busy ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />} Approve and add to BKB</button>
    </div>}
  </form>
}

export function BkbReview() {
  const [state, setState] = useState<ProposalState>('PENDING')
  const [stats, setStats] = useState<BkbStats>()
  const [proposals, setProposals] = useState<BkbProposal[]>()
  const [selected, setSelected] = useState<string>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<BkbBrand[]>()
  const [searching, setSearching] = useState(false)
  const [version, setVersion] = useState(0)          // bumped to load the list again
  useEffect(() => {
    let live = true
    void Promise.all([getBkbStats(), listProposals(state)]).then(([nextStats, items]) => {
      if (!live) return
      setStats(nextStats); setProposals(items); setError('')
      setSelected((old) => items.some((item) => item.id === old) ? old : items[0]?.id)
    }, (caught: unknown) => { if (live) { setProposals([]); setError(message(caught)) } })
    return () => { live = false }
  }, [state, version])
  const reload = () => setVersion((old) => old + 1)
  const search = async (event: FormEvent) => {
    event.preventDefault()
    if (query.trim().length < 2) return
    setSearching(true)
    try { setFound(await searchBkb(query.trim())) } catch (caught) { setFound([]); setError(message(caught)) } finally { setSearching(false) }
  }
  const current = proposals?.find((item) => item.id === selected)
  return <div>
    <div className="page-intro"><div><span className="eyebrow"><span className="eyebrow-line" /> BRAND KNOWLEDGE BASE</span><h1>BKB Review</h1><p>Brands found by Brand Lookup that are not in the BKB yet. Check the details, then add them to the BKB or reject them.</p></div>
      <div className="intro-chip"><Database size={15} /> {stats ? stats.available ? `${stats.brands.toLocaleString('en-US')} BRANDS · ${stats.pending} PENDING` : 'BKB NOT LOADED' : 'LOADING'}</div></div>
    {stats && !stats.available && <div className="bkb-error" role="alert"><p>The backend has no BKB loaded{stats.error ? `: ${stats.error}` : '.'}</p></div>}
    {error && <div className="bkb-error" role="alert"><p>{error}</p></div>}
    {notice && <div className="bkb-notice" role="status"><Check size={16} /> {notice}</div>}

    <div className="bkb-layout">
      <section className="panel bkb-list" aria-label="Proposals">
        <div className="bkb-tabs" role="tablist">{(['PENDING', 'APPROVED', 'REJECTED'] as const).map((item) => <button key={item} role="tab" aria-selected={state === item} className={state === item ? 'active' : ''} onClick={() => { setProposals(undefined); setState(item) }}>{item[0] + item.slice(1).toLowerCase()}</button>)}
          <button className="bkb-refresh" aria-label="Refresh" title="Refresh" onClick={reload}><RefreshCw size={15} /></button></div>
        {!proposals ? <p className="brand-empty"><LoaderCircle size={15} className="spin" /> Loading proposals…</p>
          : proposals.length ? <ul>{proposals.map((item) => <li key={item.id}><button className={item.id === selected ? 'active' : ''} onClick={() => { setSelected(item.id); setNotice('') }}>
            <strong>{item.name}</strong><small>{item.observed[0]?.registeredDomain ?? item.domains[0] ?? '—'} · {item.logos.length} {item.logos.length === 1 ? 'logo' : 'logos'}{item.observed.length > 1 && ` · seen ${item.observed.length}×`}</small><small>{item.createdAt ? formatDate(item.createdAt) : ''}</small></button></li>)}</ul>
            : <EmptyState icon={<Database size={25} />} title={state === 'PENDING' ? 'Nothing to review' : 'No proposals here'} description={state === 'PENDING' ? 'When a scan finds a brand that is not in the BKB, it appears here.' : 'Reviewed proposals are listed here.'} />}
        <form className="bkb-search" onSubmit={search}><label htmlFor="bkb-search">Is a brand already in the BKB?</label><div className="search-field"><Search size={16} /><input id="bkb-search" placeholder="Name, alias or domain…" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
          {searching ? <p className="brand-empty"><LoaderCircle size={15} className="spin" /> Searching…</p> : found && (found.length ? <ul className="bkb-brand-list">{found.map((brand) => <BrandRow key={brand.brandId} brand={brand} />)}</ul> : <p className="microcopy">No brand in the BKB matches.</p>)}</form>
      </section>
      {current ? <ProposalEditor key={current.id + current.status} proposal={current} onDone={(text) => { setNotice(text); reload() }} />
        : <section className="panel bkb-editor bkb-editor-empty"><p>{proposals ? 'Select a proposal to review it.' : ''}</p></section>}
    </div>
  </div>
}
