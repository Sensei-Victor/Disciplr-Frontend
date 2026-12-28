import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { parseAnalyticsSummary, apiAnalyticsSummary } from '../api'
import { clearCache } from '../queryCache'

// ── parseAnalyticsSummary ─────────────────────────────────────────────────────

describe('parseAnalyticsSummary()', () => {
  it('returns empty object for null input', () => {
    expect(parseAnalyticsSummary(null)).toEqual({})
  })

  it('returns empty object for non-object input', () => {
    expect(parseAnalyticsSummary('string')).toEqual({})
    expect(parseAnalyticsSummary(42)).toEqual({})
  })

  it('parses all valid finite fields', () => {
    const result = parseAnalyticsSummary({
      avgSuccessRate: 72.5,
      avgDurationDays: 16,
      avgStreak: 4,
      avgMilestonesPerMonth: 6,
      generatedAt: '2026-12-01T00:00:00Z',
    })
    expect(result.avgSuccessRate).toBe(72.5)
    expect(result.avgDurationDays).toBe(16)
    expect(result.avgStreak).toBe(4)
    expect(result.avgMilestonesPerMonth).toBe(6)
    expect(result.generatedAt).toBe('2026-12-01T00:00:00Z')
  })

  it('omits a field whose value is NaN', () => {
    const result = parseAnalyticsSummary({ avgSuccessRate: NaN, avgDurationDays: 10 })
    expect(result).not.toHaveProperty('avgSuccessRate')
    expect(result.avgDurationDays).toBe(10)
  })

  it('omits a field whose value is Infinity', () => {
    const result = parseAnalyticsSummary({ avgSuccessRate: Infinity })
    expect(result).not.toHaveProperty('avgSuccessRate')
  })

  it('omits a field whose value is a non-numeric string', () => {
    const result = parseAnalyticsSummary({ avgStreak: 'n/a' })
    expect(result).not.toHaveProperty('avgStreak')
  })

  it('coerces numeric strings to numbers', () => {
    const result = parseAnalyticsSummary({ avgSuccessRate: '68.0' })
    expect(result.avgSuccessRate).toBe(68)
  })

  it('omits generatedAt when it is not a string', () => {
    const result = parseAnalyticsSummary({ generatedAt: 1234567890 })
    expect(result).not.toHaveProperty('generatedAt')
  })

  it('omits null fields instead of turning them into 0', () => {
    expect(parseAnalyticsSummary({ avgStreak: null, avgSuccessRate: '' })).toEqual({})
  })

  it('returns empty object when all fields are missing', () => {
    expect(parseAnalyticsSummary({})).toEqual({})
  })
})

// ── apiAnalyticsSummary ───────────────────────────────────────────────────────

describe('apiAnalyticsSummary()', () => {
  beforeEach(() => {
    clearCache()
    vi.stubEnv('VITE_API', 'https://api.test/api')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    clearCache()
  })

  it('returns a parsed PlatformSummary on a successful fetch', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        avgSuccessRate: 68,
        avgDurationDays: 14,
        avgStreak: 3,
        avgMilestonesPerMonth: 5,
        generatedAt: '2026-12-01T00:00:00Z',
      }),
    }))

    const result = await apiAnalyticsSummary()
    expect(result.avgSuccessRate).toBe(68)
    expect(result.avgDurationDays).toBe(14)
    expect(result.avgStreak).toBe(3)
    expect(result.avgMilestonesPerMonth).toBe(5)
    expect(result.generatedAt).toBe('2026-12-01T00:00:00Z')
  })

  it('throws when the response is not ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) }))
    await expect(apiAnalyticsSummary()).rejects.toThrow('400')
  })

  it('caches the promise so fetch is called only once for concurrent calls', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ avgSuccessRate: 70 }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await Promise.all([apiAnalyticsSummary(), apiAnalyticsSummary(), apiAnalyticsSummary()])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('issues a new fetch after the cache is cleared', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ avgSuccessRate: 70 }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await apiAnalyticsSummary()
    clearCache()
    await apiAnalyticsSummary()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
