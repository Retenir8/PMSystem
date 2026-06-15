import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock3,
  Gauge,
  Layers3,
  Search,
  SlidersHorizontal,
  TrendingUp,
  Users,
} from 'lucide-react'

import { CyberHeader } from '../features/dashboard/components/CyberHeader'
import {
  getPerformanceOverview,
  type PerformanceGrade,
  type PerformanceOrderRecord,
  type PerformanceOverview,
  type PerformanceSlaStatus,
  type PerformanceTeamRecord,
  type PerformanceWorkerRecord,
} from '../services/performanceService'
import { TechCard } from '../shared/ui/TechCard'

type GradeFilter = 'all' | PerformanceGrade

const gradeFilters: Array<{ value: GradeFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: '优秀', label: '优秀' },
  { value: '良好', label: '良好' },
  { value: '关注', label: '关注' },
]

const gradeClass: Record<PerformanceGrade, string> = {
  优秀: 'border-emerald-300/24 bg-emerald-400/10 text-emerald-100',
  良好: 'border-cyan-300/24 bg-cyan-400/10 text-cyan-100',
  关注: 'border-amber-300/24 bg-amber-400/10 text-amber-100',
}

const slaClass: Record<PerformanceSlaStatus, string> = {
  达标: 'border-emerald-300/24 bg-emerald-400/10 text-emerald-100',
  临期: 'border-amber-300/24 bg-amber-400/10 text-amber-100',
  逾期: 'border-rose-300/24 bg-rose-500/10 text-rose-100',
  跟踪中: 'border-cyan-300/20 bg-cyan-400/10 text-cyan-100',
  已取消: 'border-slate-300/18 bg-slate-400/10 text-slate-300',
}

const workerStatusClass: Record<string, string> = {
  在线: 'border-emerald-300/20 bg-emerald-400/10 text-emerald-100',
  作业中: 'border-cyan-300/22 bg-cyan-400/10 text-cyan-100',
  休整: 'border-amber-300/22 bg-amber-400/10 text-amber-100',
  离线: 'border-slate-300/18 bg-slate-400/10 text-slate-300',
}

function formatInteger(value: number) {
  return new Intl.NumberFormat('zh-CN').format(value)
}

function formatPercent(value: number) {
  return `${Math.round(value)}%`
}

function formatMinutes(value: number) {
  return value > 0 ? `${value} 分钟` : '未记录'
}

function formatHours(value: number) {
  return value > 0 ? `${value.toFixed(1)} 小时` : '未闭环'
}

function buildSearchText(record: PerformanceWorkerRecord) {
  return [
    record.name,
    record.employeeCode,
    record.teamName,
    record.role,
    record.specialty,
    record.statusLabel,
    record.latestOrderTitle,
    record.latestOrderCode,
  ]
    .join(' ')
    .toLowerCase()
}

function filterWorkers(
  records: PerformanceWorkerRecord[],
  query: string,
  gradeFilter: GradeFilter,
  teamFilter: string,
) {
  const keyword = query.trim().toLowerCase()

  return records.filter((record) => {
    if (gradeFilter !== 'all' && record.grade !== gradeFilter) {
      return false
    }

    if (teamFilter !== 'all' && record.teamName !== teamFilter) {
      return false
    }

    return keyword ? buildSearchText(record).includes(keyword) : true
  })
}

function getOrdersForWorker(orders: PerformanceOrderRecord[], worker: PerformanceWorkerRecord | null) {
  if (!worker) {
    return []
  }

  return orders.filter((order) => order.workerName === worker.name)
}

function MetricTile({
  icon: Icon,
  label,
  value,
  note,
  tone = 'cyan',
}: {
  icon: typeof Award
  label: string
  value: string
  note: string
  tone?: 'cyan' | 'rose' | 'amber' | 'emerald'
}) {
  const toneClass = {
    cyan: 'border-cyan-300/15 bg-cyan-400/10 text-cyan-100',
    rose: 'border-rose-300/18 bg-rose-500/10 text-rose-100',
    amber: 'border-amber-300/18 bg-amber-400/10 text-amber-100',
    emerald: 'border-emerald-300/18 bg-emerald-400/10 text-emerald-100',
  }[tone]

  return (
    <div className={`min-w-0 border px-4 py-3 ${toneClass}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs tracking-[0.14em] text-slate-300/72">{label}</span>
        <Icon className="h-4 w-4 shrink-0 opacity-80" />
      </div>
      <div className="mt-2 flex items-end gap-2">
        <span className="font-display text-2xl leading-none tracking-[0.04em]">{value}</span>
        <span className="mb-0.5 truncate text-xs text-slate-300/64">{note}</span>
      </div>
    </div>
  )
}

function GradeBadge({ grade }: { grade: PerformanceGrade }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap border px-2.5 py-1 text-xs tracking-[0.12em] ${gradeClass[grade]}`}
    >
      {grade}
    </span>
  )
}

function SlaBadge({ status }: { status: PerformanceSlaStatus }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap border px-2.5 py-1 text-xs tracking-[0.12em] ${slaClass[status]}`}
    >
      {status}
    </span>
  )
}

function WorkerStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap border px-2.5 py-1 text-xs tracking-[0.12em] ${
        workerStatusClass[status] ?? workerStatusClass.离线
      }`}
    >
      {status}
    </span>
  )
}

function ScoreBar({ value, tone = 'cyan' }: { value: number; tone?: 'cyan' | 'emerald' | 'amber' | 'rose' }) {
  const colorClass = {
    cyan: 'from-cyan-300 to-sky-400',
    emerald: 'from-emerald-300 to-cyan-300',
    amber: 'from-amber-300 to-orange-300',
    rose: 'from-rose-300 to-amber-300',
  }[tone]

  return (
    <div className="h-2 overflow-hidden bg-slate-800/80">
      <div
        className={`h-full bg-gradient-to-r ${colorClass} shadow-[0_0_16px_rgba(20,184,166,0.22)]`}
        style={{ width: `${Math.max(4, Math.min(100, value))}%` }}
      />
    </div>
  )
}

function EmptyState() {
  return (
    <div className="flex h-full min-h-[260px] flex-col items-center justify-center border border-dashed border-cyan-300/16 bg-slate-950/28 px-6 text-center">
      <Layers3 className="h-11 w-11 text-cyan-200/62" />
      <div className="mt-4 font-display text-lg tracking-[0.14em] text-cyan-100">
        未匹配到绩效对象
      </div>
      <div className="mt-2 max-w-md text-sm leading-6 text-slate-300/72">
        当前筛选条件下没有人员记录，可调整关键词、绩效等级或班组范围。
      </div>
    </div>
  )
}

function WorkerTable({
  records,
  selectedWorkerId,
  onSelectWorker,
}: {
  records: PerformanceWorkerRecord[]
  selectedWorkerId: string | null
  onSelectWorker: (workerId: string) => void
}) {
  if (records.length === 0) {
    return <EmptyState />
  }

  return (
    <div className="h-full min-h-0 overflow-auto">
      <table className="w-full min-w-[1040px] border-separate border-spacing-0 text-left">
        <thead className="sticky top-0 z-10 bg-[#f7fffc]/96 text-xs tracking-[0.14em] text-cyan-300/70 backdrop-blur">
          <tr>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">排名</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">人员</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">班组</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">负载</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">工单</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">准时率</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">响应</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">得分</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => {
            const selected = selectedWorkerId === record.id
            const loadTone = record.loadPercent >= 82 ? 'rose' : record.loadPercent >= 62 ? 'amber' : 'cyan'

            return (
              <tr
                key={record.id}
                tabIndex={0}
                onClick={() => onSelectWorker(record.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelectWorker(record.id)
                  }
                }}
                className={[
                  'group cursor-pointer transition outline-none',
                  selected
                    ? 'bg-cyan-300/10'
                    : 'bg-slate-950/14 hover:bg-cyan-300/6 focus:bg-cyan-300/8',
                ].join(' ')}
              >
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <div className="font-display text-xl text-cyan-100">#{record.rank}</div>
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <div className="flex min-w-[180px] items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-cyan-300/18 bg-cyan-300/10 font-display text-sm text-cyan-100">
                      {record.name.slice(0, 1)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium text-slate-100">{record.name}</span>
                        <GradeBadge grade={record.grade} />
                      </div>
                      <div className="mt-1 truncate text-xs text-slate-400">
                        {record.employeeCode} · {record.role}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <div className="max-w-[180px] truncate text-sm text-slate-200/86">
                    {record.teamName}
                  </div>
                  <div className="mt-1 text-xs text-cyan-300/58">{record.specialty}</div>
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <div className="w-[128px]">
                    <div className="flex items-center justify-between text-xs text-slate-300/72">
                      <span>当前负载</span>
                      <span className="font-display text-slate-100">{record.loadPercent}%</span>
                    </div>
                    <div className="mt-2">
                      <ScoreBar value={record.loadPercent} tone={loadTone} />
                    </div>
                  </div>
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <div className="text-sm tabular-nums text-slate-100">
                    {record.activeOrderCount} 处理中 / {record.closedOrderCount} 闭环
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    高风险 {record.highRiskOrderCount} · 逾期 {record.overdueOrderCount}
                  </div>
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <div className="font-display text-lg text-emerald-100">
                    {formatPercent(record.onTimeRate)}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    接单率 {formatPercent(record.acceptanceRate)}
                  </div>
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <div className="text-sm tabular-nums text-cyan-100">
                    {formatMinutes(record.avgResponseMinutes)}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    闭环 {formatHours(record.avgClosureHours)}
                  </div>
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="font-display text-2xl text-cyan-100">{record.score}</span>
                    <WorkerStatusBadge status={record.statusLabel} />
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function DetailMetric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="border border-cyan-400/10 bg-slate-950/30 px-3 py-3">
      <div className="text-xs tracking-[0.12em] text-cyan-300/62">{label}</div>
      <div className="mt-1 font-display text-xl text-slate-100">{value}</div>
      <div className="mt-1 truncate text-xs text-slate-400">{note}</div>
    </div>
  )
}

function WorkerDetail({
  record,
  orders,
}: {
  record: PerformanceWorkerRecord | null
  orders: PerformanceOrderRecord[]
}) {
  if (!record) {
    return (
      <div className="flex h-full min-h-[360px] flex-col items-center justify-center text-center text-slate-300/72">
        <Award className="h-12 w-12 text-cyan-200/56" />
        <div className="mt-4 text-sm tracking-[0.16em]">请选择一名人员</div>
      </div>
    )
  }

  const activeOrders = orders.filter((order) => order.statusText !== '已闭环' && order.statusText !== '已完成')
  const scoreTone = record.score >= 90 ? 'emerald' : record.score >= 78 ? 'cyan' : 'amber'

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-cyan-400/10 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs tracking-[0.16em] text-cyan-300/68">
              {record.employeeCode} · {record.teamName}
            </div>
            <h3 className="mt-2 truncate font-display text-xl tracking-[0.08em] text-cyan-100">
              {record.name}
            </h3>
          </div>
          <GradeBadge grade={record.grade} />
        </div>

        <div className="mt-4 grid grid-cols-[112px_minmax(0,1fr)] gap-4">
          <div className="border border-cyan-400/12 bg-slate-950/34 px-4 py-4 text-center">
            <div className="text-xs tracking-[0.14em] text-slate-300/62">综合得分</div>
            <div className="mt-2 font-display text-4xl leading-none text-cyan-100">{record.score}</div>
            <div className="mt-2 text-xs text-slate-400">排名 #{record.rank}</div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center justify-between text-xs tracking-[0.12em] text-slate-300/72">
              <span>负载指数</span>
              <span>{record.loadPercent}%</span>
            </div>
            <div className="mt-2">
              <ScoreBar value={record.loadPercent} tone={scoreTone} />
            </div>
            <div className="mt-4 text-sm leading-6 text-slate-200/82">
              {record.role}，专长 {record.specialty}。最近关联工单 {record.latestOrderCode}：
              {record.latestOrderTitle}
            </div>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="mt-4 grid grid-cols-2 gap-2">
          <DetailMetric
            label="准时闭环"
            value={formatPercent(record.onTimeRate)}
            note={`${record.closedOrderCount} 单已闭环`}
          />
          <DetailMetric
            label="平均响应"
            value={formatMinutes(record.avgResponseMinutes)}
            note={`接单率 ${formatPercent(record.acceptanceRate)}`}
          />
          <DetailMetric
            label="高风险承接"
            value={formatInteger(record.highRiskOrderCount)}
            note={`${record.activeOrderCount} 单处理中`}
          />
          <DetailMetric
            label="逾期工单"
            value={formatInteger(record.overdueOrderCount)}
            note={`${record.pendingReviewCount} 单待审核`}
          />
        </div>

        <div className="mt-5">
          <div className="mb-3 flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-300/72">
            <TrendingUp className="h-4 w-4" />
            近六日得分
          </div>
          <div className="grid grid-cols-6 gap-2">
            {record.trend.map((point) => (
              <div key={point.label} className="min-w-0">
                <div className="flex h-24 items-end border border-cyan-400/10 bg-slate-950/30 px-2 py-2">
                  <div
                    className="w-full bg-gradient-to-t from-cyan-500/55 to-emerald-300/80"
                    style={{ height: `${Math.max(12, point.score)}%` }}
                  />
                </div>
                <div className="mt-2 truncate text-center text-xs text-slate-400">{point.label}</div>
                <div className="text-center font-display text-sm text-cyan-100">{point.score}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5">
          <div className="mb-3 flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-300/72">
            <Clock3 className="h-4 w-4" />
            在办工单
          </div>
          <div className="grid gap-2">
            {(activeOrders.length > 0 ? activeOrders : orders).slice(0, 3).map((order) => (
              <div
                key={order.id}
                className="border border-cyan-400/10 bg-slate-950/34 px-3 py-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm text-slate-100">{order.title}</div>
                    <div className="mt-1 truncate text-xs text-slate-400">
                      {order.code} · {order.towerName} · 截止 {order.dueAt}
                    </div>
                  </div>
                  <SlaBadge status={order.slaStatus} />
                </div>
                <div className="mt-3">
                  <ScoreBar value={order.progress} tone={order.slaStatus === '逾期' ? 'rose' : 'cyan'} />
                </div>
              </div>
            ))}
            {orders.length === 0 ? (
              <div className="border border-dashed border-cyan-300/14 bg-slate-950/24 px-3 py-4 text-center text-sm text-slate-400">
                暂无关联工单
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}

function TeamRankPanel({ teams }: { teams: PerformanceTeamRecord[] }) {
  return (
    <div className="grid h-full min-h-0 gap-2 overflow-y-auto pr-1">
      {teams.map((team, index) => {
        const tone = team.overdueOrderCount > 0 ? 'amber' : index === 0 ? 'emerald' : 'cyan'

        return (
          <div key={team.id} className="border border-cyan-400/10 bg-slate-950/30 px-3 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-slate-100">{team.teamName}</div>
                <div className="mt-1 text-xs text-slate-400">
                  {team.workerCount} 人 · {team.activeOrderCount} 单在办 · {team.closedOrderCount} 单闭环
                </div>
              </div>
              <div className="font-display text-xl text-cyan-100">{team.avgScore}</div>
            </div>
            <div className="mt-3">
              <ScoreBar value={team.avgScore} tone={tone} />
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-xs text-slate-300/72">
              <span>准时 {formatPercent(team.onTimeRate)}</span>
              <span>响应 {formatMinutes(team.avgResponseMinutes)}</span>
              <span>逾期 {team.overdueOrderCount}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function PerformanceManagementPage() {
  const [overview, setOverview] = useState<PerformanceOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [gradeFilter, setGradeFilter] = useState<GradeFilter>('all')
  const [teamFilter, setTeamFilter] = useState('all')
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    getPerformanceOverview()
      .then((data) => {
        if (!active) {
          return
        }

        setOverview(data)
        setSelectedWorkerId(data.workers[0]?.id ?? null)
      })
      .catch(() => {
        if (active) {
          setError('绩效管理数据加载失败，请稍后重试。')
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  const filteredWorkers = useMemo(() => {
    if (!overview) {
      return []
    }

    return filterWorkers(overview.workers, query, gradeFilter, teamFilter)
  }, [gradeFilter, overview, query, teamFilter])

  const selectedWorker = useMemo(
    () =>
      filteredWorkers.find((worker) => worker.id === selectedWorkerId) ??
      filteredWorkers[0] ??
      null,
    [filteredWorkers, selectedWorkerId],
  )

  const selectedOrders = useMemo(
    () => getOrdersForWorker(overview?.orders ?? [], selectedWorker),
    [overview?.orders, selectedWorker],
  )

  if (loading) {
    return (
      <div className="dashboard-shell flex h-[100dvh] items-center justify-center px-6 py-4">
        <div className="tech-card w-full max-w-md px-6 py-6 text-center text-slate-100">
          <div className="panel-corners">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="relative z-[1]">
            <div className="font-display text-lg tracking-[0.22em] text-cyan-100">
              绩效管理加载中
            </div>
            <div className="mt-3 text-sm tracking-[0.14em] text-slate-300/82">
              正在聚合人员、工单、时限和闭环数据...
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (error || !overview) {
    return (
      <div className="dashboard-shell flex h-[100dvh] items-center justify-center px-6 py-4">
        <div className="tech-card w-full max-w-md px-6 py-6 text-center text-slate-100">
          <div className="panel-corners">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="relative z-[1]">
            <div className="font-display text-lg tracking-[0.22em] text-rose-200">
              绩效链路异常
            </div>
            <div className="mt-3 text-sm tracking-[0.14em] text-slate-300/82">
              {error ?? '未能加载绩效管理数据。'}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <main className="dashboard-shell mx-auto flex h-[100dvh] w-[calc(100vw-12px)] max-w-[2560px] flex-col gap-2 px-3 py-2 text-slate-100 xl:gap-3 xl:px-4 xl:py-3">
      <CyberHeader summary={overview.summary} />

      <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-2 xl:gap-3">
        <div className="grid grid-cols-4 overflow-hidden border border-cyan-400/12 bg-slate-950/26 backdrop-blur md:grid-cols-4">
          <MetricTile
            icon={Gauge}
            label="综合绩效"
            value={`${overview.metrics.avgScore}`}
            note={`${overview.metrics.workerCount} 名人员`}
            tone="cyan"
          />
          <MetricTile
            icon={CheckCircle2}
            label="准时闭环"
            value={formatPercent(overview.metrics.onTimeRate)}
            note={`${overview.metrics.closedOrders} 单已闭环`}
            tone="emerald"
          />
          <MetricTile
            icon={Clock3}
            label="平均响应"
            value={formatMinutes(overview.metrics.avgResponseMinutes)}
            note={`闭环 ${formatHours(overview.metrics.avgClosureHours)}`}
            tone="amber"
          />
          <MetricTile
            icon={AlertTriangle}
            label="逾期工单"
            value={formatInteger(overview.metrics.overdueOrders)}
            note={`${overview.metrics.highRiskOrders} 单高风险`}
            tone="rose"
          />
        </div>

        <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_430px] gap-2 xl:grid-cols-[minmax(0,1fr)_480px] xl:gap-3">
          <TechCard
            title="绩效看板"
            subtitle="PERFORMANCE OPS"
            contentClassName="flex min-h-0 flex-col gap-3"
            headerAction={
              <div className="inline-flex items-center gap-2 border border-cyan-400/14 bg-slate-950/44 px-3 py-1.5 text-xs tracking-[0.14em] text-cyan-100">
                <SlidersHorizontal className="h-4 w-4" />
                得分优先
              </div>
            }
          >
            <div className="grid gap-3 xl:grid-cols-[minmax(280px,1fr)_auto_auto]">
              <label className="flex min-w-0 items-center gap-2 border border-cyan-400/14 bg-slate-950/42 px-3 py-2 text-sm text-slate-100 focus-within:border-cyan-300/34">
                <Search className="h-4 w-4 shrink-0 text-cyan-300/64" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="搜索人员、班组、专长、工单"
                  className="min-w-0 flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-400/64"
                />
              </label>

              <div className="inline-grid grid-cols-4 border border-cyan-400/14 bg-slate-950/42 p-1">
                {gradeFilters.map((item) => {
                  const active = gradeFilter === item.value

                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setGradeFilter(item.value)}
                      className={[
                        'px-3 py-1.5 text-xs tracking-[0.14em] transition',
                        active
                          ? 'bg-cyan-300/14 text-cyan-100 shadow-[0_0_14px_rgba(20,184,166,0.12)]'
                          : 'text-slate-300/70 hover:text-cyan-100',
                      ].join(' ')}
                    >
                      {item.label}
                    </button>
                  )
                })}
              </div>

              <select
                value={teamFilter}
                onChange={(event) => setTeamFilter(event.target.value)}
                className="max-w-[240px] border border-cyan-400/14 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-cyan-300/34"
              >
                <option value="all">全部班组</option>
                {overview.teamOptions.map((teamName) => (
                  <option key={teamName} value={teamName}>
                    {teamName}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-h-0 flex-1 border border-cyan-400/10 bg-slate-950/24">
              <WorkerTable
                records={filteredWorkers}
                selectedWorkerId={selectedWorker?.id ?? null}
                onSelectWorker={setSelectedWorkerId}
              />
            </div>
          </TechCard>

          <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_260px] gap-2 xl:gap-3">
            <TechCard
              title="个人详情"
              subtitle="WORKER DETAIL"
              contentClassName="min-h-0"
              headerAction={
                selectedWorker ? (
                  <WorkerStatusBadge status={selectedWorker.statusLabel} />
                ) : null
              }
            >
              <WorkerDetail record={selectedWorker} orders={selectedOrders} />
            </TechCard>

            <TechCard
              title="班组排行"
              subtitle="TEAM RANK"
              contentClassName="min-h-0"
              headerAction={
                <div className="inline-flex items-center gap-2 border border-cyan-400/14 bg-slate-950/44 px-3 py-1.5 text-xs tracking-[0.14em] text-cyan-100">
                  <Users className="h-4 w-4" />
                  {overview.teams.length} 组
                </div>
              }
            >
              <TeamRankPanel teams={overview.teams} />
            </TechCard>
          </div>
        </div>
      </div>
    </main>
  )
}
