import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeBenchmarkData } from '../analyticsData'
import { BenchmarkSection } from '../analytics/BenchmarkSection'
import { clearCache } from '../../services/queryCache'
import { setDemoMode } from '../../services/demoMode'
import { computeAnalyticsKpis } from '../../utils/analyticsKpis'
import { logger } from '../../utils/logger'

const kpis = computeAnalyticsKpis([])
const FULL_SUMMARY = {
  avgSuccessRate: 68,
  avgDurationDays: 14,
  avgStreak: 3,
  avgMilestonesPerMonth: 5,
  generatedAt: '2026-12-01T00:00:00Z',
}

let fetchMock: ReturnType<typeof vi.fn>

function respondWith(body: unknown) {
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => body } as Response)
}

beforeEach(() => {
  clearCache()
  setDemoMode(false)
  vi.stubEnv('VITE_API', 'https://api.test/api')
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(logger, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  clearCache()
  setDemoMode(false)
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('computeBenchmarkData()', () => {
  const baseKpis = { averageSuccessRate: 80, totalMilestones: 10, streak: 5, avgDuration: 20 }

  it('returns platform: undefined for every row when no platform arg supplied', () => {
    const rows = computeBenchmarkData(baseKpis)
    for (const row of rows) {
      expect(row.platform).toBeUndefined()
    }
  })

  it('populates platform fields from the platform arg', () => {
    const rows = computeBenchmarkData(baseKpis, {
      avgSuccessRate: 68, avgDurationDays: 14, avgStreak: 3, avgMilestonesPerMonth: 5,
    })
    expect(rows[0]).toMatchObject({ id: 'successRate', platform: 68 })
    expect(rows[1]).toMatchObject({ id: 'avgDuration', platform: 14 })
    expect(rows[2]).toMatchObject({ id: 'streak', platform: 3  })
    expect(rows[3]).toMatchObject({ id: 'milestonesPerMonth', platform: 5  })
  })

  it('leaves a row platform undefined when that field is absent from the arg', () => {
    const rows = computeBenchmarkData(baseKpis, { avgSuccessRate: 68 })
    expect(rows[0].platform).toBe(68)
    expect(rows[1].platform).toBeUndefined()
    expect(rows[2].platform).toBeUndefined()
    expect(rows[3].platform).toBeUndefined()
  })

  it('rounds you value for Success Rate', () => {
    const rows = computeBenchmarkData({ averageSuccessRate: 72.7, totalMilestones: 0 })
    expect(rows[0].you).toBe(73)
  })

  it('carries units on each row', () => {
    const rows = computeBenchmarkData(baseKpis)
    expect(rows[0].unit).toBe('%')
    expect(rows[1].unit).toBe('d')
    expect(rows[2].unit).toBe('')
    expect(rows[3].unit).toBe('')
  })
})

describe('BenchmarkSection', () => {
  it('renders platform bars and arrows when the API returns a full summary', async () => {
    respondWith(FULL_SUMMARY)
    render(<BenchmarkSection kpis={kpis} />)

    expect(await screen.findAllByText('Platform avg')).toHaveLength(4)
    expect(screen.getAllByText(/[↑↓] You:/)).toHaveLength(4)
    expect(screen.queryByTestId('bench-unavailable')).not.toBeInTheDocument()
    expect(screen.getByText(/Platform data as of/)).toBeInTheDocument()
  })

  it('hides the comparison only for the metric with a NaN value', async () => {
    respondWith({ ...FULL_SUMMARY, avgSuccessRate: NaN })
    render(<BenchmarkSection kpis={kpis} />)

    expect(await screen.findAllByText('Platform avg')).toHaveLength(3)
    expect(screen.getAllByText(/[↑↓] You:/)).toHaveLength(3)
  })

  it('shows "Platform average unavailable" and no arrows when the fetch fails', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400, json: async () => ({}) } as Response)
    render(<BenchmarkSection kpis={kpis} />)

    expect(await screen.findByTestId('bench-unavailable')).toHaveTextContent('Platform average unavailable')
    expect(screen.queryByText('Platform avg')).not.toBeInTheDocument()
    expect(screen.queryByText(/[↑↓]/)).not.toBeInTheDocument()
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('BENCH_SUMMARY_FETCH_ERR'),
      expect.anything(),
    )
  })

  it('never calls the API in fixture or demo mode', () => {
    vi.stubEnv('VITE_API', '')
    const view = render(<BenchmarkSection kpis={kpis} />)
    expect(screen.getByTestId('bench-unavailable')).toBeInTheDocument()
    view.unmount()

    vi.stubEnv('VITE_API', 'https://api.test/api')
    setDemoMode(true)
    render(<BenchmarkSection kpis={kpis} />)
    expect(screen.getByTestId('bench-unavailable')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
