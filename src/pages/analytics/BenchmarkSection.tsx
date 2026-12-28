import { useMemo } from 'react'
import type { KpiMetrics } from '../../utils/analyticsKpis'
import { computeBenchmarkData, type BenchmarkMetricId } from '../analyticsData'
import { useT, type MessageKey } from '../../i18n'
import { usePlatformBenchmarks } from '../../hooks/usePlatformBenchmarks'
import { formatDate, formatNumber } from '../../utils/format'
import { Card, SectionTitle } from './AnalyticsPrimitives'

const METRIC_KEYS: Record<BenchmarkMetricId, MessageKey> = {
  successRate: 'analytics.benchmark.metrics.successRate',
  avgDuration: 'analytics.benchmark.metrics.avgDuration',
  streak: 'analytics.benchmark.metrics.streak',
  milestonesPerMonth: 'analytics.benchmark.metrics.milestonesPerMonth',
}

export function BenchmarkSection({
  kpis,
}: {
  kpis: KpiMetrics
}) {
  const t = useT()
  const platformBenchmarks = usePlatformBenchmarks()
  const summary = platformBenchmarks.status === 'ready' ? platformBenchmarks.summary : undefined
  const benchmarkData = useMemo(() => computeBenchmarkData(kpis, summary), [kpis, summary])
  // An empty summary has nothing to compare against, so it counts as unavailable.
  const isUnavailable =
    platformBenchmarks.status === 'unavailable' ||
    (summary !== undefined && benchmarkData.every((item) => item.platform === undefined))
  const generatedAt =
    summary?.generatedAt && !Number.isNaN(Date.parse(summary.generatedAt)) ? summary.generatedAt : null
  const unitLabel = (unit: '%' | 'd' | '') =>
    unit === 'd' ? t('analytics.benchmark.unitDays') : unit

  return (
    <div className="analytics-section">
      <SectionTitle>{t('analytics.benchmark.title')}</SectionTitle>
      <Card>
        {isUnavailable && (
          <p className="an-text-muted" data-testid="bench-unavailable">
            {t('analytics.benchmark.platformUnavailable')}
          </p>
        )}
        {!isUnavailable && generatedAt && (
          <p className="an-text-muted">
            {t('analytics.benchmark.platformAsOf', { date: formatDate(generatedAt) })}
          </p>
        )}
        <div className="bench-grid bench-grid--benchmark">
          {benchmarkData.map((item, i) => {
            const { platform } = item
            const scale = Math.max(item.you, platform ?? 0) * 1.2 || 1
            const value = `${formatNumber(item.you)}${unitLabel(item.unit)}`
            return (
            <div key={i}>
              <div className="bench-head">
                <span className="bench-metric">{t(METRIC_KEYS[item.id])}</span>
                <span
                  className={`bench-delta ${platform === undefined ? 'an-text-muted' : item.you >= platform ? 'an-text-success' : 'an-text-failed'}`}
                >
                  {platform === undefined
                    ? t('analytics.benchmark.youValueOnly', { value })
                    : t('analytics.benchmark.youValue', {
                        direction: item.you >= platform ? '↑' : '↓',
                        value,
                      })}
                </span>
              </div>
              {/* Your bar */}
              <div className="bench-bar-block">
                <div className="bench-bar-label an-text-success">
                  {t('analytics.benchmark.you')}
                </div>
                <div className="progress-track">
                  <div
                    className="disciplr-progress-bar progress-bar an-bg-success"
                    style={{
                      width: `${Math.min((item.you / scale) * 100, 100)}%`,
                    }}
                  />
                </div>
              </div>
              {/* Platform bar: only when a real value exists */}
              {platform !== undefined && (
                <div>
                  <div className="bench-bar-label an-text-muted">
                    {t('analytics.benchmark.platformAvg')}
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-bar an-bg-muted"
                      style={{
                        width: `${Math.min((platform / scale) * 100, 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}
