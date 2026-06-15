import { ArrowUpRight, FileWarning, Send, ShieldAlert, Users } from 'lucide-react'

import type { DashboardDetailPanel } from './DashboardDetailOverlay'
import type { AlertRecord, DispatchStaff, TowerDetail } from '../../../services/types'
import { TechCard } from '../../../shared/ui/TechCard'

interface DashboardSummaryBarProps {
  alerts: AlertRecord[]
  selectedAlert: AlertRecord | null
  towerDetail: TowerDetail | null
  selectedStaff: DispatchStaff | null
  dispatchMessage: string | null
  isDispatching: boolean
  onDispatch: () => void
  onOpenDetail: (panel: DashboardDetailPanel) => void
}

const riskToneMap = {
  high: 'border-rose-400/25 bg-rose-500/10 text-rose-100',
  medium: 'border-amber-300/25 bg-amber-400/10 text-amber-100',
  low: 'border-emerald-300/25 bg-emerald-400/10 text-emerald-100',
} as const

const riskLabelMap = {
  high: '高危',
  medium: '中危',
  low: '低危',
} as const

export function DashboardSummaryBar({
  alerts,
  selectedAlert,
  towerDetail,
  selectedStaff,
  dispatchMessage,
  isDispatching,
  onDispatch,
  onOpenDetail,
}: DashboardSummaryBarProps) {
  const topAlerts = alerts.slice(0, 3)
  const weather = towerDetail?.weather
  const latestRisk = towerDetail?.recentTrend.at(-1)?.riskIndex ?? 0
  const dispatchSummary = selectedAlert
    ? `清理 ${towerDetail?.tower.name ?? '目标塔位'} ${selectedAlert.title}`
    : '等待选中告警后生成任务摘要'

  return (
    <div className="grid min-h-0 grid-cols-[1.12fr_0.86fr_1fr] gap-3 xl:grid-cols-[1.2fr_0.82fr_1fr] xl:gap-4">
      <TechCard
        title="预警摘要"
        className="h-full min-h-0"
        contentClassName="h-full"
        headerAction={
          <DetailButton onClick={() => onOpenDetail('alerts')} label="查看详情" />
        }
      >
        <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_250px] gap-3 xl:grid-cols-[minmax(0,1fr)_280px]">
          <div className="flex min-h-0 flex-col justify-between rounded-[18px] border border-cyan-400/12 bg-slate-950/48 px-4 py-3">
            <div>
              <div className="flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-300/72">
                <ShieldAlert className="h-4 w-4" />
                当前焦点告警
              </div>
              <div className="mt-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display text-[22px] leading-tight tracking-[0.1em] text-cyan-100">
                    {selectedAlert?.title ?? '暂无告警'}
                  </div>
                  <div className="mt-2 text-[15px] text-slate-300/76">
                    {selectedAlert?.location ?? '等待地图或列表选择目标点位'}
                  </div>
                </div>
                {selectedAlert ? (
                  <span
                    className={[
                      'shrink-0 rounded-full border px-2.5 py-1 text-xs tracking-[0.12em]',
                      riskToneMap[selectedAlert.riskLevel],
                    ].join(' ')}
                  >
                    {riskLabelMap[selectedAlert.riskLevel]}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-sm text-slate-300/82">
              <MetricChip label="活跃告警" value={`${alerts.length} 条`} />
              <MetricChip label="告警时间" value={selectedAlert?.timestamp ?? '--:--:--'} />
            </div>
          </div>

          <div className="flex min-h-0 min-w-0 flex-col gap-2.5 overflow-hidden rounded-[18px] border border-cyan-400/12 bg-slate-950/48 px-3 py-3">
            <div className="text-xs tracking-[0.16em] text-slate-400">
              最近告警
            </div>
            <div className="grid min-h-0 gap-2">
              {topAlerts.map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => onOpenDetail('alerts')}
                  className="min-w-0 overflow-hidden rounded-[14px] border border-cyan-400/10 bg-slate-950/40 px-3 py-2 text-left transition hover:border-cyan-300/24 hover:bg-slate-900/64"
                >
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-sm text-cyan-100">{alert.title}</span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-cyan-300/70" />
                  </div>
                  <div className="mt-1 max-w-full truncate text-xs text-slate-400">{alert.location}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </TechCard>

      <TechCard
        title="环境摘要"
        className="h-full min-h-0"
        contentClassName="h-full"
        headerAction={
          <DetailButton onClick={() => onOpenDetail('weather')} label="查看详情" />
        }
      >
        <div className="grid h-full min-h-0 grid-cols-[168px_minmax(0,1fr)] gap-3">
          <div className="flex h-full flex-col justify-between rounded-[18px] border border-cyan-400/12 bg-slate-950/48 px-4 py-3">
            <div className="text-xs tracking-[0.16em] text-cyan-300/72">
              风险指数
            </div>
            <div className="font-display text-5xl tracking-[0.14em] text-cyan-100">
              {latestRisk}
            </div>
            <div className="text-sm text-slate-400">
              {weather?.warningLabel ?? '当前环境平稳'}
            </div>
          </div>

          <div className="grid h-full grid-cols-2 gap-2.5">
            <MetricCard label="温度" value={`${weather?.temperatureC ?? '--'}°C`} />
            <MetricCard label="湿度" value={`${weather?.humidity ?? '--'}%`} />
            <MetricCard
              label="风速"
              value={`${weather?.windSpeed ?? '--'} 米/秒`}
              danger={(weather?.windSpeed ?? 0) >= 11}
            />
            <MetricCard label="风向" value={weather?.windDirection ?? '--'} />
          </div>
        </div>
      </TechCard>

      <TechCard
        title="派单摘要"
        className="h-full min-h-0"
        contentClassName="h-full"
        headerAction={
          <DetailButton onClick={() => onOpenDetail('dispatch')} label="查看详情" />
        }
      >
        <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_220px] gap-3">
          <div className="flex min-h-0 flex-col justify-between rounded-[18px] border border-cyan-400/12 bg-slate-950/48 px-4 py-3">
            <div>
              <div className="flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-300/72">
                <FileWarning className="h-4 w-4" />
                当前任务
              </div>
              <div className="mt-3 font-display text-[22px] tracking-[0.12em] text-cyan-100">
                {dispatchSummary}
              </div>
              <div className="mt-2 text-sm text-slate-300/76">
                {dispatchMessage ?? '保持底部摘要简洁，完整人员列表和工单流转在详情内查看。'}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3">
              <div className="text-sm text-slate-300/82">
                目标人员：
                <span className="ml-2 text-cyan-100">
                  {selectedStaff?.name ?? '待选择'}
                </span>
              </div>
              <button
                type="button"
                onClick={onDispatch}
                disabled={!selectedAlert || !selectedStaff || isDispatching}
                className="inline-flex items-center gap-2 rounded-full border border-cyan-300/24 bg-cyan-500/10 px-4 py-2 text-sm tracking-[0.14em] text-cyan-100 transition hover:border-cyan-200/40 hover:bg-cyan-400/16 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send className="h-4 w-4" />
                {isDispatching ? '派发中' : '快速派发'}
              </button>
            </div>
          </div>

          <div className="flex min-h-0 flex-col gap-2.5 rounded-[18px] border border-cyan-400/12 bg-slate-950/48 px-3 py-3">
            <div className="flex items-center gap-2 text-xs tracking-[0.16em] text-slate-400">
              <Users className="h-4 w-4 text-cyan-300/74" />
              调度人员
            </div>
            <div className="rounded-[14px] border border-cyan-400/10 bg-slate-950/45 px-3 py-2.5">
              <div className="text-sm text-cyan-100">{selectedStaff?.name ?? '待分配'}</div>
              <div className="mt-1 text-sm text-slate-400">
                {selectedStaff
                  ? `${selectedStaff.distanceKm.toFixed(1)} 千米 · ${selectedStaff.specialty}`
                  : '请选择合适人员'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenDetail('dispatch')}
              className="mt-auto rounded-[14px] border border-cyan-400/12 bg-slate-950/40 px-3 py-2 text-left text-sm text-slate-300 transition hover:border-cyan-300/24 hover:bg-slate-900/64"
            >
              查看完整人员池、工单状态与回执
            </button>
          </div>
        </div>
      </TechCard>
    </div>
  )
}

interface DetailButtonProps {
  label: string
  onClick: () => void
}

function DetailButton({ label, onClick }: DetailButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-cyan-400/18 bg-slate-950/48 px-3 py-1.5 text-xs tracking-[0.14em] text-cyan-100 transition hover:border-cyan-300/35 hover:bg-cyan-500/10"
    >
      {label}
    </button>
  )
}

interface MetricCardProps {
  label: string
  value: string
  danger?: boolean
}

function MetricCard({ label, value, danger }: MetricCardProps) {
  return (
    <div className="rounded-[16px] border border-cyan-400/12 bg-slate-950/45 px-3 py-3">
      <div className="text-xs tracking-[0.16em] text-slate-400">{label}</div>
      <div
        className={[
          'mt-2 font-display text-[26px] tracking-[0.12em]',
          danger ? 'danger-text text-rose-200' : 'text-cyan-100',
        ].join(' ')}
      >
        {value}
      </div>
    </div>
  )
}

interface MetricChipProps {
  label: string
  value: string
}

function MetricChip({ label, value }: MetricChipProps) {
  return (
    <div className="rounded-[14px] border border-cyan-400/10 bg-slate-950/40 px-3 py-2">
      <div className="text-xs tracking-[0.14em] text-slate-400">{label}</div>
      <div className="mt-1 text-[15px] text-cyan-100">{value}</div>
    </div>
  )
}
