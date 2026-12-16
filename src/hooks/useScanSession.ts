import { useSyncExternalStore } from 'react'
import { getScanSession, subscribeScanSession } from '../services/scanSession'
export function useScanSession() { return useSyncExternalStore(subscribeScanSession, getScanSession) }
