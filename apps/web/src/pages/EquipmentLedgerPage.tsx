import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Layers3,
  MapPin,
  Search,
  SlidersHorizontal,
  Wrench,
} from 'lucide-react'

import { CyberHeader } from '../features/dashboard/components/CyberHeader'
import {
  getEquipmentLedgerOverview,
  type EquipmentLedgerOverview,
  type EquipmentLedgerRecord,
  type EquipmentStatus,
} from '../services/equipmentLedgerService'
import type { RiskLevel } from '../services/types'
import { TechCard } from '../shared/ui/TechCard'

type RiskFilter = 'all' | RiskLevel
type StatusFilter = 'all' | EquipmentStatus

const riskLabels: Record<RiskLevel, string> = {
  high: '高风险',
  medium: '中风险',
  low: '低风险',
}

const riskBadgeClass: Record<RiskLevel, string> = {
  high: 'border-rose-300/28 bg-rose-500/13 text-rose-100 shadow-[0_0_18px_rgba(255,93,115,0.12)]',
  medium: 'border-amber-300/28 bg-amber-400/12 text-amber-100 shadow-[0_0_18px_rgba(255,183,74,0.1)]',
  low: 'border-emerald-300/24 bg-emerald-400/10 text-emerald-100',
}

const riskDotClass: Record<RiskLevel, string> = {
  high: 'bg-rose-300 shadow-[0_0_14px_rgba(255,93,115,0.68)]',
  medium: 'bg-amber-300 shadow-[0_0_14px_rgba(255,183,74,0.58)]',
  low: 'bg-emerald-300 shadow-[0_0_14px_rgba(73,240,165,0.48)]',
}

const statusBadgeClass: Record<EquipmentStatus, string> = {
  在线: 'border-emerald-300/20 bg-emerald-400/10 text-emerald-100',
  关注: 'border-amber-300/22 bg-amber-400/10 text-amber-100',
  检修中: 'border-cyan-300/24 bg-cyan-400/10 text-cyan-100',
  离线: 'border-slate-300/18 bg-slate-400/10 text-slate-300',
}

const riskFilters: Array<{ value: RiskFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'high', label: '高' },
  { value: 'medium', label: '中' },
  { value: 'low', label: '低' },
]

const statusFilters: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: '全部状态' },
  { value: '在线', label: '在线' },
  { value: '关注', label: '关注' },
  { value: '检修中', label: '检修中' },
  { value: '离线', label: '离线' },
]

function formatInteger(value: number) {
  return new Intl.NumberFormat('zh-CN').format(value)
}

function buildSearchText(record: EquipmentLedgerRecord) {
  return [
    record.towerCode,
    record.towerName,
    record.lineName,
    record.lineCode,
    record.jurisdiction,
    record.ownerTeam,
    record.latestHazardTitle,
    record.terrainType,
    ...record.riskFactors,
  ]
    .join(' ')
    .toLowerCase()
}

function filterRecords(
  records: EquipmentLedgerRecord[],
  query: string,
  riskFilter: RiskFilter,
  statusFilter: StatusFilter,
  lineFilter: string,
) {
  const keyword = query.trim().toLowerCase()

  return records.filter((record) => {
    if (riskFilter !== 'all' && record.riskLevel !== riskFilter) {
      return false
    }

    if (statusFilter !== 'all' && record.status !== statusFilter) {
      return false
    }

    if (lineFilter !== 'all' && record.lineName !== lineFilter) {
      return false
    }

    return keyword ? buildSearchText(record).includes(keyword) : true
  })
}

function getAssetSummary(records: EquipmentLedgerRecord[]) {
  const highRiskCount = records.filter((record) => record.riskLevel === 'high').length
  const openOrders = records.reduce((sum, record) => sum + record.openWorkOrderCount, 0)
  const activeHazards = records.reduce((sum, record) => sum + record.activeHazardCount, 0)
  const averageHealth =
    records.length > 0
      ? Math.round(records.reduce((sum, record) => sum + record.healthIndex, 0) / records.length)
      : 100

  return { highRiskCount, openOrders, activeHazards, averageHealth }
}

function MetricTile({
  icon: Icon,
  label,
  value,
  note,
  tone = 'cyan',
}: {
  icon: typeof Database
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

function RiskBadge({ riskLevel }: { riskLevel: RiskLevel }) {
  return (
    <span
      className={`inline-flex items-center gap-2 whitespace-nowrap border px-2.5 py-1 text-xs tracking-[0.12em] ${riskBadgeClass[riskLevel]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${riskDotClass[riskLevel]}`} />
      {riskLabels[riskLevel]}
    </span>
  )
}

function StatusBadge({ status }: { status: EquipmentStatus }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap border px-2.5 py-1 text-xs tracking-[0.12em] ${statusBadgeClass[status]}`}
    >
      {status}
    </span>
  )
}

function EmptyState() {
  return (
    <div className="flex h-full min-h-[260px] flex-col items-center justify-center border border-dashed border-cyan-300/16 bg-slate-950/28 px-6 text-center">
      <Layers3 className="h-11 w-11 text-cyan-200/62" />
      <div className="mt-4 font-display text-lg tracking-[0.14em] text-cyan-100">
        未匹配到设备
      </div>
      <div className="mt-2 max-w-md text-sm leading-6 text-slate-300/72">
        当前筛选条件下没有台账记录，可调整关键词、风险等级或线路范围。
      </div>
    </div>
  )
}

function DetailField({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="min-w-0 border-b border-cyan-400/8 py-3 last:border-b-0">
      <div className="text-xs tracking-[0.14em] text-cyan-300/60">{label}</div>
      <div className="mt-1 truncate text-sm text-slate-100">{value}</div>
    </div>
  )
}

function EquipmentDetail({ record }: { record: EquipmentLedgerRecord | null }) {
  if (!record) {
    return (
      <div className="flex h-full min-h-[360px] flex-col items-center justify-center text-center text-slate-300/72">
        <Database className="h-12 w-12 text-cyan-200/56" />
        <div className="mt-4 text-sm tracking-[0.16em]">请选择一条设备台账</div>
      </div>
    )
  }

  const coordinateText =
    record.coordinates.latitude !== null && record.coordinates.longitude !== null
      ? `${record.coordinates.latitude.toFixed(5)}, ${record.coordinates.longitude.toFixed(5)}`
      : '暂无坐标'

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-cyan-400/10 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs tracking-[0.16em] text-cyan-300/68">
              {record.towerCode}
            </div>
            <h3 className="mt-2 line-clamp-2 font-display text-xl tracking-[0.08em] text-cyan-100">
              {record.towerName}
            </h3>
          </div>
          <RiskBadge riskLevel={record.riskLevel} />
        </div>

        <div className="mt-4 grid grid-cols-3 overflow-hidden border border-cyan-400/12 bg-slate-950/34">
          <div className="border-r border-cyan-400/10 px-3 py-3">
            <div className="text-xs text-slate-300/62">风险分</div>
            <div className="mt-1 font-display text-xl text-rose-100">{record.riskScore}</div>
          </div>
          <div className="border-r border-cyan-400/10 px-3 py-3">
            <div className="text-xs text-slate-300/62">健康度</div>
            <div className="mt-1 font-display text-xl text-emerald-100">{record.healthIndex}</div>
          </div>
          <div className="px-3 py-3">
            <div className="text-xs text-slate-300/62">待处理</div>
            <div className="mt-1 font-display text-xl text-cyan-100">{record.openWorkOrderCount}</div>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="grid grid-cols-2 gap-x-4">
          <DetailField label="所属线路" value={record.lineName} />
          <DetailField label="电压等级" value={`${record.voltageLevel}kV`} />
          <DetailField label="属地单位" value={record.ownerTeam} />
          <DetailField label="管辖区域" value={record.jurisdiction} />
          <DetailField label="坐标" value={coordinateText} />
          <DetailField label="通道类型" value={record.terrainType} />
          <DetailField label="维护等级" value={`${record.maintenanceLevel} 级`} />
          <DetailField label="路径序号" value={record.routeOrder ? String(record.routeOrder) : '未标注'} />
          <DetailField label="最近巡检" value={record.latestInspectionAt} />
          <DetailField label="最近检修" value={record.lastMaintenanceAt} />
          <DetailField label="下次巡检" value={record.nextInspectionAt} />
          <DetailField label="设备状态" value={record.status} />
        </div>

        <div className="mt-5">
          <div className="mb-3 flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-300/72">
            <AlertTriangle className="h-4 w-4" />
            风险要点
          </div>
          <div className="grid gap-2">
            {record.riskFactors.map((factor) => (
              <div
                key={factor}
                className="border border-cyan-400/10 bg-slate-950/34 px-3 py-2 text-sm leading-6 text-slate-200/86"
              >
                {factor}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function EquipmentTable({
  records,
  selectedRecordId,
  onSelectRecord,
}: {
  records: EquipmentLedgerRecord[]
  selectedRecordId: string | null
  onSelectRecord: (recordId: string) => void
}) {
  if (records.length === 0) {
    return <EmptyState />
  }

  return (
    <div className="h-full min-h-0 overflow-auto">
      <table className="w-full min-w-[1040px] border-separate border-spacing-0 text-left">
        <thead className="sticky top-0 z-10 bg-[#f7fffc]/96 text-xs tracking-[0.14em] text-cyan-300/70 backdrop-blur">
          <tr>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">风险</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">设备</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">所属线路</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">区域</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">状态</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">隐患</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">最近巡检</th>
            <th className="border-b border-cyan-400/12 px-4 py-3 font-medium">下次巡检</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => {
            const selected = selectedRecordId === record.id

            return (
              <tr
                key={record.id}
                tabIndex={0}
                onClick={() => onSelectRecord(record.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelectRecord(record.id)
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
                  <div className="flex items-center gap-3">
                    <RiskBadge riskLevel={record.riskLevel} />
                    <span className="font-display text-sm tabular-nums text-slate-100">
                      {record.riskScore}
                    </span>
                  </div>
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <div className="max-w-[220px]">
                    <div className="truncate font-medium text-slate-100">{record.towerName}</div>
                    <div className="mt-1 text-xs tracking-[0.1em] text-slate-400">{record.towerCode}</div>
                  </div>
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <div className="max-w-[240px] truncate text-sm text-slate-200/86">
                    {record.lineName}
                  </div>
                  <div className="mt-1 text-xs text-cyan-300/58">{record.voltageLevel}kV</div>
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <div className="flex max-w-[180px] items-center gap-2 text-sm text-slate-200/84">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-cyan-300/58" />
                    <span className="truncate">{record.jurisdiction}</span>
                  </div>
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <StatusBadge status={record.status} />
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3">
                  <div className="max-w-[220px] truncate text-sm text-slate-200/86">
                    {record.latestHazardTitle}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {record.activeHazardCount} 项隐患 / {record.openWorkOrderCount} 张工单
                  </div>
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3 text-sm tabular-nums text-slate-200/78">
                  {record.latestInspectionAt}
                </td>
                <td className="border-b border-cyan-400/10 px-4 py-3 text-sm tabular-nums text-cyan-100/86">
                  {record.nextInspectionAt}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function EquipmentLedgerPage() {
  const [overview, setOverview] = useState<EquipmentLedgerOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [lineFilter, setLineFilter] = useState('all')
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    getEquipmentLedgerOverview()
      .then((data) => {
        if (!active) {
          return
        }

        setOverview(data)
        setSelectedRecordId(data.records[0]?.id ?? null)
      })
      .catch(() => {
        if (active) {
          setError('设备台账数据加载失败，请稍后重试。')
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

  const filteredRecords = useMemo(() => {
    if (!overview) {
      return []
    }

    return filterRecords(overview.records, query, riskFilter, statusFilter, lineFilter)
  }, [lineFilter, overview, query, riskFilter, statusFilter])

  const selectedRecord = useMemo(
    () => filteredRecords.find((record) => record.id === selectedRecordId) ?? filteredRecords[0] ?? null,
    [filteredRecords, selectedRecordId],
  )

  const assetSummary = useMemo(
    () => getAssetSummary(overview?.records ?? []),
    [overview],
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
              设备台账加载中
            </div>
            <div className="mt-3 text-sm tracking-[0.14em] text-slate-300/82">
              正在聚合线路、杆塔、隐患和工单数据...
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
              台账链路异常
            </div>
            <div className="mt-3 text-sm tracking-[0.14em] text-slate-300/82">
              {error ?? '未能加载设备台账数据。'}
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
            icon={Database}
            label="纳管设备"
            value={formatInteger(overview.records.length)}
            note={`${overview.lineOptions.length} 条线路`}
          />
          <MetricTile
            icon={AlertTriangle}
            label="高风险设备"
            value={formatInteger(assetSummary.highRiskCount)}
            note="已置顶"
            tone="rose"
          />
          <MetricTile
            icon={Wrench}
            label="待处理工单"
            value={formatInteger(assetSummary.openOrders)}
            note={`${assetSummary.activeHazards} 项活动隐患`}
            tone="amber"
          />
          <MetricTile
            icon={CheckCircle2}
            label="平均健康度"
            value={`${assetSummary.averageHealth}`}
            note="风险反向指数"
            tone="emerald"
          />
        </div>

        <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_430px] gap-2 xl:grid-cols-[minmax(0,1fr)_480px] xl:gap-3">
          <TechCard
            title="设备台账"
            subtitle="ASSET LEDGER"
            contentClassName="flex min-h-0 flex-col gap-3"
            headerAction={
              <div className="inline-flex items-center gap-2 border border-cyan-400/14 bg-slate-950/44 px-3 py-1.5 text-xs tracking-[0.14em] text-cyan-100">
                <SlidersHorizontal className="h-4 w-4" />
                风险优先
              </div>
            }
          >
            <div className="grid gap-3 xl:grid-cols-[minmax(280px,1fr)_auto_auto]">
              <label className="flex min-w-0 items-center gap-2 border border-cyan-400/14 bg-slate-950/42 px-3 py-2 text-sm text-slate-100 focus-within:border-cyan-300/34">
                <Search className="h-4 w-4 shrink-0 text-cyan-300/64" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="搜索设备、线路、区域、隐患"
                  className="min-w-0 flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-400/64"
                />
              </label>

              <div className="inline-grid grid-cols-4 border border-cyan-400/14 bg-slate-950/42 p-1">
                {riskFilters.map((item) => {
                  const active = riskFilter === item.value

                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setRiskFilter(item.value)}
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

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                  className="border border-cyan-400/14 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-cyan-300/34"
                >
                  {statusFilters.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>

                <select
                  value={lineFilter}
                  onChange={(event) => setLineFilter(event.target.value)}
                  className="max-w-[220px] border border-cyan-400/14 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-cyan-300/34"
                >
                  <option value="all">全部线路</option>
                  {overview.lineOptions.map((lineName) => (
                    <option key={lineName} value={lineName}>
                      {lineName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="min-h-0 flex-1 border border-cyan-400/10 bg-slate-950/24">
              <EquipmentTable
                records={filteredRecords}
                selectedRecordId={selectedRecord?.id ?? null}
                onSelectRecord={setSelectedRecordId}
              />
            </div>
          </TechCard>

          <TechCard
            title="设备详情"
            subtitle="ASSET DETAIL"
            contentClassName="min-h-0"
            headerAction={
              selectedRecord ? (
                <StatusBadge status={selectedRecord.status} />
              ) : null
            }
          >
            <EquipmentDetail record={selectedRecord} />
          </TechCard>
        </div>
      </div>
    </main>
  )
}
