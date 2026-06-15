import { Bot, CircleAlert, Eye, LocateFixed } from 'lucide-react'

import type { AlertRecord } from '../../../services/types'
import { TechCard } from '../../../shared/ui/TechCard'

interface AlertPanelProps {
  alerts: AlertRecord[]
  selectedAlertId: string | null
  onSelectAlert: (alertId: string) => void
}

const riskStyles = {
  high: {
    pill: 'border-rose-400/30 bg-rose-500/12 text-rose-200',
    dot: 'bg-rose-400 shadow-[0_0_12px_rgba(255,93,115,0.85)]',
    label: '高危',
  },
  medium: {
    pill: 'border-amber-300/30 bg-amber-400/10 text-amber-100',
    dot: 'bg-amber-300 shadow-[0_0_12px_rgba(255,183,74,0.7)]',
    label: '中危',
  },
  low: {
    pill: 'border-emerald-300/25 bg-emerald-400/10 text-emerald-100',
    dot: 'bg-emerald-300 shadow-[0_0_12px_rgba(73,240,165,0.72)]',
    label: '低危',
  },
} as const

export function AlertPanel({
  alerts,
  selectedAlertId,
  onSelectAlert,
}: AlertPanelProps) {
  const selectedAlert =
    alerts.find((alert) => alert.id === selectedAlertId) ?? alerts[0] ?? null

  return (
    <TechCard
      title="实时预警列表"
      className="h-full min-h-0 animate-fade-slide-in [animation-delay:180ms]"
      contentClassName="h-full"
      headerAction={
        <div className="flex items-center gap-2 rounded-full border border-cyan-400/20 px-3 py-1 text-xs tracking-[0.14em] text-cyan-200/80">
          <CircleAlert className="h-4 w-4" />
          人工复核待命
        </div>
      }
    >
      <div className="grid h-full min-h-0 grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)] gap-3 xl:gap-4">
        <div className="min-h-0 overflow-hidden">
          <div className="mb-3 flex items-center justify-between text-xs tracking-[0.18em] text-slate-400">
            <span>最新告警</span>
            <span>{alerts.length} 条</span>
          </div>
          <div className="mask-fade-bottom flex h-full min-h-0 flex-col gap-2.5 overflow-auto pr-1">
            {alerts.map((alert) => {
              const tone = riskStyles[alert.riskLevel]
              const active = alert.id === selectedAlert?.id

              return (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => onSelectAlert(alert.id)}
                  className={[
                    'rounded-[18px] border px-3 py-2.5 text-left transition duration-200 xl:px-4 xl:py-3',
                    active
                      ? 'border-cyan-300/35 bg-cyan-400/10 shadow-[0_0_18px_rgba(20,184,166,0.12)]'
                      : 'border-cyan-400/12 bg-slate-950/45 hover:border-cyan-300/30 hover:bg-slate-900/65',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className={['h-2.5 w-2.5 rounded-full', tone.dot].join(' ')} />
                      <span className="font-display text-sm tracking-[0.16em] text-cyan-100">
                        {alert.title}
                      </span>
                    </div>
                    <span
                      className={[
                        'rounded-full border px-2 py-1 text-[11px] uppercase tracking-[0.18em]',
                        tone.pill,
                      ].join(' ')}
                    >
                      {tone.label}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center gap-2 text-xs tracking-[0.12em] text-slate-300/75">
                    <LocateFixed className="h-3.5 w-3.5 text-cyan-300/80" />
                    {alert.location}
                  </div>
                    <div className="mt-2 text-xs tracking-[0.14em] text-slate-400">
                      {alert.timestamp}
                    </div>
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid min-h-0 grid-rows-[minmax(128px,0.56fr)_minmax(0,0.44fr)] gap-3">
          <div className="rounded-[18px] border border-cyan-400/15 bg-slate-950/55 p-2.5 xl:p-3">
            <div className="mb-3 flex items-center justify-between text-xs tracking-[0.16em] text-cyan-200/76">
              <span className="flex items-center gap-2">
                <Eye className="h-4 w-4" />
                巡检画面预览
              </span>
              <span>智能标注</span>
            </div>
            <div className="relative h-[clamp(120px,14.5vh,182px)] overflow-hidden rounded-[16px] border border-cyan-400/14 bg-slate-950/80 xl:h-[clamp(132px,15.6vh,198px)]">
              {selectedAlert ? (
                <img
                  src={selectedAlert.imageUrl}
                  alt={selectedAlert.title}
                  className="h-full w-full object-cover"
                />
              ) : null}
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_transparent_30%,_rgba(4,8,16,0.3)_100%)]" />
            </div>
          </div>

          <div className="min-h-0 overflow-auto rounded-[18px] border border-cyan-400/15 bg-slate-950/55 p-3 xl:p-4">
            <div className="flex items-center gap-2 text-xs tracking-[0.18em] text-cyan-200/78">
              <Bot className="h-4 w-4" />
              智能诊断报告
            </div>
            <div className="diagnosis-text mt-3 text-sm leading-5 text-slate-200/90 xl:mt-4 xl:leading-6">
              {selectedAlert?.diagnosis ?? '暂无告警详情。'}
            </div>
          </div>
        </div>
      </div>
    </TechCard>
  )
}
