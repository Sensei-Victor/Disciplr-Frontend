import { useEffect, useState } from 'react'
import { apiAnalyticsSummary, isApiEnabled, type PlatformSummary } from '../services/api'
import { isDemoModeActive } from '../services/demoMode'
import { logger } from '../utils/logger'

export type PlatformBenchmarksState =
  | { status: 'loading' }
  | { status: 'ready'; summary: PlatformSummary }
  | { status: 'unavailable' }

/** Platform averages for the Benchmarking card. Fixture and demo mode never call the API. */
export function usePlatformBenchmarks(): PlatformBenchmarksState {
  const [state, setState] = useState<PlatformBenchmarksState>(() =>
    isApiEnabled() && !isDemoModeActive() ? { status: 'loading' } : { status: 'unavailable' },
  )

  useEffect(() => {
    if (!isApiEnabled() || isDemoModeActive()) {
      setState({ status: 'unavailable' })
      return
    }
    let cancelled = false
    apiAnalyticsSummary()
      .then((summary) => {
        if (!cancelled) setState({ status: 'ready', summary })
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          logger.warn('[BENCH_SUMMARY_FETCH_ERR] Platform summary unavailable', err)
          setState({ status: 'unavailable' })
        }
      })
    return () => { cancelled = true }
  }, [])

  return state
}
