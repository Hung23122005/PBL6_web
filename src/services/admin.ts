// Admin sign-in. The backend checks the password against its stored hash and returns a signed token that
// expires; the token lives in sessionStorage (gone when the tab closes) and goes out as X-Admin-Token.
import { useSyncExternalStore } from 'react'
import { API_URL } from './api'

const STORE_KEY = 'phishguard.admin'
export const ADMIN_HEADER = 'X-Admin-Token'
export interface AdminSession { token: string; username: string; expiresAt: number }

const listeners = new Set<() => void>()
let cached: AdminSession | null | undefined            // undefined = not read from sessionStorage yet

function read(): AdminSession | null {
  try {
    const data = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? 'null') as Partial<AdminSession> | null
    if (data && typeof data.token === 'string' && typeof data.username === 'string' && typeof data.expiresAt === 'number') return data as AdminSession
  } catch { /* unreadable storage: signed out */ }
  return null
}
function write(session: AdminSession | null) {
  cached = session
  try { if (session) sessionStorage.setItem(STORE_KEY, JSON.stringify(session)); else sessionStorage.removeItem(STORE_KEY) } catch { /* private mode: this page only */ }
  listeners.forEach((listener) => listener())
}
/** The current admin session, or null when signed out or expired. */
export function adminSession(): AdminSession | null {
  if (cached === undefined) cached = read()
  if (cached && cached.expiresAt * 1000 <= Date.now()) {          // expired: drop it quietly (this runs while rendering)
    cached = null
    try { sessionStorage.removeItem(STORE_KEY) } catch { /* nothing to remove */ }
  }
  return cached ?? null
}
export const signOut = () => write(null)
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const useAdmin = () => useSyncExternalStore(subscribe, adminSession)

export async function signIn(username: string, password: string): Promise<AdminSession> {
  let response: Response
  try {
    response = await fetch(`${API_URL}/api/v1/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }), signal: AbortSignal.timeout(30000) })
  } catch { throw new Error('Cannot connect to the backend.') }
  const body = await response.json().catch(() => null) as { token?: unknown; username?: unknown; expires_at?: unknown; detail?: unknown } | null
  if (response.ok && typeof body?.token === 'string' && typeof body.expires_at === 'number') {
    const session = { token: body.token, username: typeof body.username === 'string' ? body.username : username, expiresAt: body.expires_at }
    write(session)
    return session
  }
  if (response.status === 401 && body?.detail === 'Wrong user name or password') throw new Error('Wrong user name or password.')
  if (response.status === 429) throw new Error('Too many wrong sign-ins. Try again in a few minutes.')
  if (response.status === 404) throw new Error('This backend has no admin sign-in yet. Update the backend.')
  throw new Error(response.status === 401 ? 'Backend authentication failed. Check the server API key configuration.' : `Backend returned HTTP ${response.status}.`)
}
