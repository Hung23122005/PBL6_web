import { scanWebsite } from './api'
import { addScan } from './history'
import type { ScanResult } from '../types/scan'

/**
 * The current website scan, kept outside React so it keeps running while you open another page
 * (Dashboard, History, About) and is still there when you come back to the scanner.
 * The job ID is kept in sessionStorage for this browser tab, so a reload resumes polling the same backend job.
 */
export type ScanStatus = 'idle' | 'running' | 'done' | 'error'
export interface ScanSession { status: ScanStatus; url: string; progress: string; result: ScanResult | null; error: string; scanId?: string }

const KEY = 'phishguard.active-scan.v1'
const IDLE: ScanSession = { status: 'idle', url: '', progress: '', result: null, error: '' }
const listeners = new Set<() => void>()
let running = false
let session: ScanSession = load()

function load(): ScanSession {
  try {
    const data = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<ScanSession> | null
    if (!data || typeof data.url !== 'string' || !['running', 'done', 'error'].includes(String(data.status))) return IDLE
    return {
      ...IDLE, status: data.status as ScanStatus, url: data.url,
      progress: typeof data.progress === 'string' ? data.progress : '',
      result: data.result && typeof data.result === 'object' ? data.result : null,
      error: typeof data.error === 'string' ? data.error : '',
      scanId: typeof data.scanId === 'string' ? data.scanId : undefined,
    }
  } catch { return IDLE }
}

function update(next: ScanSession) {
  session = next
  try {
    if (session.status === 'idle') sessionStorage.removeItem(KEY)
    else sessionStorage.setItem(KEY, JSON.stringify(session))
  } catch { /* storage disabled or full: the scan still runs in memory */ }
  listeners.forEach((listener) => listener())
}

function run(url: string, resumeScanId?: string) {
  running = true
  void scanWebsite(url, undefined,
    (stage, partial) => update({ ...session, progress: stage, result: partial ?? session.result }),
    { scanId: resumeScanId, onScanId: (scanId) => { if (scanId !== session.scanId) update({ ...session, scanId }) } })
    .then((scan) => { addScan(scan); update({ ...session, status: 'done', result: scan, progress: '', error: '' }) })
    .catch((cause: unknown) => update({ ...session, status: 'error', error: cause instanceof Error ? cause.message : 'Scan failed. Please try again.' }))
    .finally(() => { running = false })
}

export function getScanSession(): ScanSession { return session }
export function subscribeScanSession(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Starts a scan unless one is already running. */
export function startScan(url: string): boolean {
  if (running) return false
  update({ ...IDLE, status: 'running', url, progress: 'Connecting to backend' })
  run(url)
  return true
}

/** Clears the finished scan (result or error). A running scan is never dropped. */
export function clearScan() { if (!running) update(IDLE) }

/** Hides a failed scan's message (you started typing a new URL); a partial result stays on screen. */
export function dismissScanError() {
  if (!running && session.status === 'error' && session.error) update(session.result ? { ...session, error: '' } : IDLE)
}

// The page was reloaded in the middle of a scan: keep following the same backend job.
if (session.status === 'running') {
  if (session.scanId) run(session.url, session.scanId)
  else update({ ...session, status: 'error', error: 'The page was reloaded before the backend accepted the scan. Please scan again.' })
}
