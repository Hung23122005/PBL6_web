import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { useAdmin } from './services/admin'

const Dashboard = lazy(() => import('./pages/Dashboard').then((module) => ({ default: module.Dashboard })))
const Scanner = lazy(() => import('./pages/Scanner').then((module) => ({ default: module.Scanner })))
const History = lazy(() => import('./pages/History').then((module) => ({ default: module.History })))
const BkbReview = lazy(() => import('./pages/BkbReview').then((module) => ({ default: module.BkbReview })))
const BkbLibrary = lazy(() => import('./pages/BkbLibrary').then((module) => ({ default: module.BkbLibrary })))
const AdminLogin = lazy(() => import('./pages/AdminLogin').then((module) => ({ default: module.AdminLogin })))
const About = lazy(() => import('./pages/About').then((module) => ({ default: module.About })))

/** Admin pages: anyone who is not signed in as admin is sent to the sign-in page. */
function AdminOnly({ children }: { children: ReactNode }) { return useAdmin() ? children : <Navigate to="/admin" replace /> }
function ScannerRoute() { const location = useLocation(); return <Scanner key={location.key} /> }

export default function App() {
  return <ErrorBoundary><BrowserRouter><AppLayout><Suspense fallback={<div className="page-skeleton" role="status" aria-label="Loading page"><i /><i /><i /></div>}><Routes>
    <Route path="/" element={<Dashboard />} />
    <Route path="/scanner" element={<ScannerRoute />} />
    <Route path="/history" element={<History />} />
    <Route path="/admin" element={<AdminLogin />} />
    <Route path="/admin/bkb" element={<AdminOnly><BkbReview /></AdminOnly>} />
    <Route path="/admin/library" element={<AdminOnly><BkbLibrary /></AdminOnly>} />
    <Route path="/about" element={<About />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></Suspense></AppLayout></BrowserRouter></ErrorBoundary>
}
