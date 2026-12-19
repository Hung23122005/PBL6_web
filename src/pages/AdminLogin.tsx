import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { LoaderCircle, LockKeyhole, LogIn } from 'lucide-react'
import { signIn, useAdmin } from '../services/admin'

/** /admin: the only way into the admin pages. Nothing in the normal user's menu links here. */
export function AdminLogin() {
  const session = useAdmin()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (session) return <Navigate to="/admin/bkb" replace />
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true); setError('')
    try { await signIn(username.trim(), password) } catch (caught) { setError(caught instanceof Error ? caught.message : 'Sign-in failed.'); setPassword('') } finally { setBusy(false) }
  }
  return <div className="admin-login">
    <form className="panel admin-login-card" onSubmit={submit}>
      <div className="admin-login-icon"><LockKeyhole size={22} /></div>
      <h1>Admin sign-in</h1>
      <p>Sign in to review brands and add them to the BKB.</p>
      {error && <div className="bkb-error" role="alert"><p>{error}</p></div>}
      <label htmlFor="admin-username">User name</label>
      <input id="admin-username" autoComplete="username" autoFocus required maxLength={64} value={username} onChange={(event) => setUsername(event.target.value)} />
      <label htmlFor="admin-password">Password</label>
      <input id="admin-password" type="password" autoComplete="current-password" required maxLength={200} value={password} onChange={(event) => setPassword(event.target.value)} />
      <button type="submit" className="button primary" disabled={busy || !username.trim() || !password}>{busy ? <LoaderCircle size={16} className="spin" /> : <LogIn size={16} />} Sign in</button>
    </form>
  </div>
}
