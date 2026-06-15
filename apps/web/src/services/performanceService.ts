import { getCollaborationOverview } from './collaborationService'
import { apiGet, mockApiEnabled } from './apiClient'
import type {
  BackendHazard,
  BackendLine,
  BackendRiskLevel,
  BackendTower,
  BackendWorker,
  BackendWorkerStatus,
  BackendWorkOrder,
  BackendWorkOrderStatus,
} from './backendTypes'
import type { DashboardSummary, RiskLevel } from './types'

export type PerformanceGrade = '优秀' | '良好' | '关注'
export type PerformanceSlaStatus = '达标' | '临期' | '逾期' | '跟踪中' | '已取消'

export interface PerformanceTrendPoint {
  label: string
  score: number
  closedOrders: number
}

export interface PerformanceWorkerRecord {
  id: string
  employeeCode: string
  name: string
  teamName: string
  role: string
  specialty: string
  statusLabel: string
  grade: PerformanceGrade
  score: number
  rank: number
  assignedOrderCount: number
  activeOrderCount: number
  closedOrderCount: number
  overdueOrderCount: number
  pendingReviewCount: number
  highRiskOrderCount: number
  acceptanceRate: number
  onTimeRate: number
  avgResponseMinutes: number
  avgClosureHours: number
  loadPercent: number
  latestOrderTitle: string
  latestOrderCode: string
  trend: PerformanceTrendPoint[]
}

export interface PerformanceTeamRecord {
  id: string
  teamName: string
  workerCount: number
  activeOrderCount: number
  closedOrderCount: number
  overdueOrderCount: number
  highRiskOrderCount: number
  avgScore: number
  onTimeRate: number
  avgResponseMinutes: number
  avgClosureHours: number
}

export interface PerformanceOrderRecord {
  id: string
  code: string
  title: string
  statusText: string
  slaStatus: PerformanceSlaStatus
  riskLevel: RiskLevel
  priority: string
  workerName: string
  teamName: string
  lineName: string
  towerName: string
  locationText: string
  responseMinutes: number | null
  closureHours: number | null
  progress: number
  dispatchedAt: string
  dueAt: string
  updatedAt: string
}

export interface PerformanceMetrics {
  workerCount: number
  activeOrders: number
  closedOrders: number
  overdueOrders: number
  highRiskOrders: number
  avgScore: number
  onTimeRate: number
  avgResponseMinutes: number
  avgClosureHours: number
}

export interface PerformanceOverview {
  summary: DashboardSummary
  metrics: PerformanceMetrics
  workers: PerformanceWorkerRecord[]
  teams: PerformanceTeamRecord[]
  orders: PerformanceOrderRecord[]
  teamOptions: string[]
}

interface RawPerformanceData {
  lines: BackendLine[]
  towers: BackendTower[]
  hazards: BackendHazard[]
  workers: BackendWorker[]
  workOrders: BackendWorkOrder[]
}

interface OrderTiming {
  responseMinutes: number | null
  closureHours: number | null
  isAccepted: boolean
  isClosed: boolean
  isActive: boolean
  isOverdue: boolean
  slaStatus: PerformanceSlaStatus
}

const CACHE_TTL_MS = 15_000
let cachedPerformance: { data: PerformanceOverview; expiresAt: number } | null = null

const highRiskLevels = new Set<BackendRiskLevel>(['critical', 'high'])

const statusLabels: Record<BackendWorkOrderStatus, string> = {
  pending_accept: '待接单',
  in_progress: '进行中',
  pending_review: '待审核',
  closed: '已闭环',
  reopened: '已驳回',
  cancelled: '已取消',
}

const progressByStatus: Record<BackendWorkOrderStatus, number> = {
  pending_accept: 18,
  in_progress: 58,
  pending_review: 86,
  closed: 100,
  reopened: 36,
  cancelled: 0,
}

function delay(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

function clone<T>(value: T): T {
  return structuredClone(value)
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function parseDate(value: string | null | undefined) {
  if (!value) {
    return null
  }

  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function minutesBetween(from: Date | null, to: Date | null) {
  if (!from || !to) {
    return null
  }

  return Math.max(1, Math.round((to.getTime() - from.getTime()) / 60_000))
}

function hoursBetween(from: Date | null, to: Date | null) {
  if (!from || !to) {
    return null
  }

  return Number(Math.max(0.1, (to.getTime() - from.getTime()) / 3_600_000).toFixed(1))
}

function formatDateTime(value: string | Date | null | undefined) {
  const date = value instanceof Date ? value : parseDate(value)
  if (!date) {
    return '未记录'
  }

  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function readNumber(payload: Record<string, unknown> | null | undefined, key: string) {
  const value = payload?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function normalizeProfileRate(value: number | null) {
  if (value === null) {
    return null
  }

  return Math.round(value <= 1 ? value * 100 : value)
}

function average(values: number[]) {
  if (values.length === 0) {
    return 0
  }

  return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1))
}

function normalizeRisk(riskLevel: BackendRiskLevel | null | undefined): RiskLevel {
  if (riskLevel === 'critical' || riskLevel === 'high') {
    return 'high'
  }

  if (riskLevel === 'medium') {
    return 'medium'
  }

  return 'low'
}

function getPriority(riskLevel: BackendRiskLevel) {
  if (riskLevel === 'critical') {
    return '紧急'
  }

  if (riskLevel === 'high') {
    return '高'
  }

  if (riskLevel === 'medium') {
    return '中'
  }

  return '低'
}

function mapWorkerStatus(status: BackendWorkerStatus) {
  if (status === 'idle') {
    return '在线'
  }

  if (status === 'busy') {
    return '作业中'
  }

  if (status === 'rest') {
    return '休整'
  }

  return '离线'
}

function getTeamName(worker: BackendWorker | undefined) {
  return worker?.team_name ?? '未分组'
}

function getRole(worker: BackendWorker) {
  return worker.role_label ?? worker.specialty ?? '现场作业'
}

function getOrderStart(order: BackendWorkOrder) {
  return parseDate(order.dispatched_at) ?? parseDate(order.created_at)
}

function getOrderAcceptedAt(order: BackendWorkOrder) {
  return (
    parseDate(order.accepted_at) ??
    parseDate(order.started_at) ??
    parseDate(order.finished_at) ??
    parseDate(order.closed_at)
  )
}

function getOrderFinishedAt(order: BackendWorkOrder) {
  return parseDate(order.closed_at) ?? parseDate(order.finished_at)
}

function getOrderTiming(order: BackendWorkOrder, now = new Date()): OrderTiming {
  const start = getOrderStart(order)
  const acceptedAt = getOrderAcceptedAt(order)
  const finishedAt = getOrderFinishedAt(order)
  const dueAt = parseDate(order.due_at)
  const isCancelled = order.status === 'cancelled'
  const isClosed = order.status === 'closed' || Boolean(order.closed_at)
  const isActive = !isClosed && !isCancelled
  const responseMinutes = minutesBetween(start, acceptedAt)
  const closureHours = hoursBetween(start, finishedAt)
  const compareDate = finishedAt ?? now
  const isOverdue = Boolean(dueAt && !isCancelled && compareDate.getTime() > dueAt.getTime())

  let slaStatus: PerformanceSlaStatus = '跟踪中'
  if (isCancelled) {
    slaStatus = '已取消'
  } else if (isClosed) {
    slaStatus = isOverdue ? '逾期' : '达标'
  } else if (dueAt && now.getTime() > dueAt.getTime()) {
    slaStatus = '逾期'
  } else if (dueAt && dueAt.getTime() - now.getTime() <= 3 * 3_600_000) {
    slaStatus = '临期'
  }

  return {
    responseMinutes,
    closureHours,
    isAccepted: Boolean(acceptedAt),
    isClosed,
    isActive,
    isOverdue,
    slaStatus,
  }
}

function getLineDisplayName(line: BackendLine | undefined, tower: BackendTower | undefined) {
  if (line) {
    return `${line.voltage_level}kV ${line.line_name}`
  }

  if (tower) {
    return `${tower.voltage_level}kV 未归属线路`
  }

  return '未定位线路'
}

function getTowerDisplayName(tower: BackendTower | undefined) {
  return tower?.tower_name ?? tower?.tower_code ?? '未定位塔位'
}

function getGrade(score: number): PerformanceGrade {
  if (score >= 90) {
    return '优秀'
  }

  if (score >= 78) {
    return '良好'
  }

  return '关注'
}

function buildTrend(seed: number, baseScore: number, closedOrders: number): PerformanceTrendPoint[] {
  const labels = ['周一', '周二', '周三', '周四', '周五', '周六']

  return labels.map((label, index) => ({
    label,
    score: clamp(Math.round(baseScore - 5 + Math.sin(seed + index) * 4 + index * 1.4), 58, 99),
    closedOrders: Math.max(0, Math.round((closedOrders / labels.length) * (0.65 + (index % 3) * 0.25))),
  }))
}

function calculateWorkerScore({
  assignedCount,
  closedCount,
  acceptedCount,
  dueCount,
  onTimeCount,
  overdueCount,
  avgResponseMinutes,
  profileOnTimeRate,
  highRiskClosedCount,
}: {
  assignedCount: number
  closedCount: number
  acceptedCount: number
  dueCount: number
  onTimeCount: number
  overdueCount: number
  avgResponseMinutes: number
  profileOnTimeRate: number | null
  highRiskClosedCount: number
}) {
  const completionRate = assignedCount > 0 ? (closedCount / assignedCount) * 100 : 86
  const acceptanceRate = assignedCount > 0 ? (acceptedCount / assignedCount) * 100 : 90
  const onTimeRate = dueCount > 0 ? (onTimeCount / dueCount) * 100 : profileOnTimeRate ?? 90
  const responseScore = 100 - Math.min(avgResponseMinutes, 120) * 0.36
  const penalty = Math.min(28, overdueCount * 7)
  const highRiskBonus = Math.min(5, highRiskClosedCount * 1.5)

  return Math.round(
    clamp(
      onTimeRate * 0.42 +
        completionRate * 0.25 +
        acceptanceRate * 0.2 +
        responseScore * 0.13 -
        penalty +
        highRiskBonus,
      1,
      99,
    ),
  )
}

function compareOrders(left: BackendWorkOrder, right: BackendWorkOrder) {
  return Date.parse(right.updated_at) - Date.parse(left.updated_at)
}

function compareWorkers(
  left: Pick<PerformanceWorkerRecord, 'score' | 'closedOrderCount'>,
  right: Pick<PerformanceWorkerRecord, 'score' | 'closedOrderCount'>,
) {
  const scoreDelta = right.score - left.score
  if (scoreDelta !== 0) {
    return scoreDelta
  }

  return right.closedOrderCount - left.closedOrderCount
}

async function fetchRawPerformance(): Promise<RawPerformanceData> {
  const [lines, towers, hazards, workers, workOrders] = await Promise.all([
    apiGet<BackendLine[]>('/lines?limit=200'),
    apiGet<BackendTower[]>('/towers?limit=200'),
    apiGet<BackendHazard[]>('/hazards?limit=200'),
    apiGet<BackendWorker[]>('/workers?limit=200'),
    apiGet<BackendWorkOrder[]>('/work-orders?limit=200'),
  ])

  return { lines, towers, hazards, workers, workOrders }
}

function toOrderRecord(
  order: BackendWorkOrder,
  context: {
    hazards: Map<string, BackendHazard>
    towers: Map<string, BackendTower>
    lines: Map<string, BackendLine>
    workers: Map<string, BackendWorker>
  },
) {
  const hazard = context.hazards.get(order.hazard_id)
  const tower = hazard?.tower_id ? context.towers.get(hazard.tower_id) : undefined
  const line = tower ? context.lines.get(tower.line_id) : undefined
  const worker = order.assigned_worker_id ? context.workers.get(order.assigned_worker_id) : undefined
  const timing = getOrderTiming(order)

  return {
    id: order.id,
    code: order.work_order_code ?? order.id.slice(0, 8),
    title: order.title ?? order.summary,
    statusText: statusLabels[order.status],
    slaStatus: timing.slaStatus,
    riskLevel: normalizeRisk(order.final_risk_level),
    priority: getPriority(order.final_risk_level),
    workerName: worker?.name ?? '未指派',
    teamName: getTeamName(worker),
    lineName: getLineDisplayName(line, tower),
    towerName: getTowerDisplayName(tower),
    locationText: order.location_text ?? getTowerDisplayName(tower),
    responseMinutes: timing.responseMinutes,
    closureHours: timing.closureHours,
    progress: progressByStatus[order.status],
    dispatchedAt: formatDateTime(order.dispatched_at ?? order.created_at),
    dueAt: formatDateTime(order.due_at),
    updatedAt: formatDateTime(order.updated_at),
  } satisfies PerformanceOrderRecord
}

function buildWorkerRecord(
  worker: BackendWorker,
  orders: BackendWorkOrder[],
  index: number,
): Omit<PerformanceWorkerRecord, 'rank'> {
  const timingList = orders.map((order) => ({ order, timing: getOrderTiming(order) }))
  const assignedOrderCount = orders.length
  const activeOrderCount = timingList.filter((item) => item.timing.isActive).length
  const closedOrderCount = timingList.filter((item) => item.timing.isClosed).length
  const overdueOrderCount = timingList.filter((item) => item.timing.isOverdue).length
  const pendingReviewCount = orders.filter((order) => order.status === 'pending_review').length
  const highRiskOrderCount = orders.filter((order) => highRiskLevels.has(order.final_risk_level)).length
  const highRiskClosedCount = timingList.filter(
    (item) => highRiskLevels.has(item.order.final_risk_level) && item.timing.isClosed,
  ).length
  const acceptedCount = timingList.filter((item) => item.timing.isAccepted).length
  const dueOrders = timingList.filter((item) => parseDate(item.order.due_at) !== null)
  const onTimeCount = dueOrders.filter((item) => !item.timing.isOverdue).length
  const responseValues = timingList
    .map((item) => item.timing.responseMinutes)
    .filter((value): value is number => value !== null)
  const closureValues = timingList
    .map((item) => item.timing.closureHours)
    .filter((value): value is number => value !== null)
  const avgResponseMinutes = Math.round(average(responseValues))
  const avgClosureHours = average(closureValues)
  const profileOnTimeRate = normalizeProfileRate(readNumber(worker.profile, 'onTimeRate'))
  const score = calculateWorkerScore({
    assignedCount: assignedOrderCount,
    closedCount: closedOrderCount,
    acceptedCount,
    dueCount: dueOrders.length,
    onTimeCount,
    overdueCount: overdueOrderCount,
    avgResponseMinutes,
    profileOnTimeRate,
    highRiskClosedCount,
  })
  const latestOrder = [...orders].sort(compareOrders)[0]
  const onTimeRate =
    dueOrders.length > 0
      ? Math.round((onTimeCount / dueOrders.length) * 100)
      : profileOnTimeRate ?? 90
  const acceptanceRate =
    assignedOrderCount > 0 ? Math.round((acceptedCount / assignedOrderCount) * 100) : 90
  const loadPercent = clamp(
    activeOrderCount * 24 +
      pendingReviewCount * 12 +
      highRiskOrderCount * 8 +
      (worker.status === 'busy' ? 14 : 0),
    8,
    99,
  )

  return {
    id: worker.id,
    employeeCode: worker.employee_code,
    name: worker.name,
    teamName: getTeamName(worker),
    role: getRole(worker),
    specialty: worker.specialty ?? '综合运维',
    statusLabel: mapWorkerStatus(worker.status),
    grade: getGrade(score),
    score,
    assignedOrderCount,
    activeOrderCount,
    closedOrderCount,
    overdueOrderCount,
    pendingReviewCount,
    highRiskOrderCount,
    acceptanceRate,
    onTimeRate,
    avgResponseMinutes,
    avgClosureHours,
    loadPercent,
    latestOrderTitle: latestOrder?.title ?? latestOrder?.summary ?? '暂无关联工单',
    latestOrderCode: latestOrder?.work_order_code ?? latestOrder?.id.slice(0, 8) ?? '--',
    trend: buildTrend(index + 1, score, closedOrderCount),
  }
}

function buildTeamRecords(workers: PerformanceWorkerRecord[]) {
  const groups = new Map<string, PerformanceWorkerRecord[]>()

  for (const worker of workers) {
    const current = groups.get(worker.teamName) ?? []
    current.push(worker)
    groups.set(worker.teamName, current)
  }

  return Array.from(groups.entries())
    .map(([teamName, teamWorkers], index): PerformanceTeamRecord => ({
      id: `team-${index}-${teamName}`,
      teamName,
      workerCount: teamWorkers.length,
      activeOrderCount: teamWorkers.reduce((sum, worker) => sum + worker.activeOrderCount, 0),
      closedOrderCount: teamWorkers.reduce((sum, worker) => sum + worker.closedOrderCount, 0),
      overdueOrderCount: teamWorkers.reduce((sum, worker) => sum + worker.overdueOrderCount, 0),
      highRiskOrderCount: teamWorkers.reduce((sum, worker) => sum + worker.highRiskOrderCount, 0),
      avgScore: Math.round(average(teamWorkers.map((worker) => worker.score))),
      onTimeRate: Math.round(average(teamWorkers.map((worker) => worker.onTimeRate))),
      avgResponseMinutes: Math.round(average(teamWorkers.map((worker) => worker.avgResponseMinutes))),
      avgClosureHours: average(teamWorkers.map((worker) => worker.avgClosureHours)),
    }))
    .sort((left, right) => right.avgScore - left.avgScore)
}

function buildMetrics(workers: PerformanceWorkerRecord[], orders: BackendWorkOrder[]): PerformanceMetrics {
  const timingList = orders.map((order) => getOrderTiming(order))
  const closedTimings = timingList.filter((timing) => timing.isClosed)
  const responseValues = timingList
    .map((timing) => timing.responseMinutes)
    .filter((value): value is number => value !== null)
  const closureValues = closedTimings
    .map((timing) => timing.closureHours)
    .filter((value): value is number => value !== null)
  const doneWithDue = orders
    .map((order) => ({ order, timing: getOrderTiming(order) }))
    .filter((item) => item.timing.isClosed && parseDate(item.order.due_at) !== null)
  const onTimeClosedCount = doneWithDue.filter((item) => !item.timing.isOverdue).length

  return {
    workerCount: workers.length,
    activeOrders: timingList.filter((timing) => timing.isActive).length,
    closedOrders: closedTimings.length,
    overdueOrders: timingList.filter((timing) => timing.isOverdue).length,
    highRiskOrders: orders.filter((order) => highRiskLevels.has(order.final_risk_level)).length,
    avgScore: Math.round(average(workers.map((worker) => worker.score))),
    onTimeRate:
      doneWithDue.length > 0
        ? Math.round((onTimeClosedCount / doneWithDue.length) * 100)
        : Math.round(average(workers.map((worker) => worker.onTimeRate))),
    avgResponseMinutes: Math.round(average(responseValues)),
    avgClosureHours: average(closureValues),
  }
}

function buildSummary(
  workers: PerformanceWorkerRecord[],
  orders: BackendWorkOrder[],
  metrics: PerformanceMetrics,
): DashboardSummary {
  return {
    equipmentCount: workers.length,
    safeHours: 128640,
    onlineRate:
      workers.length > 0
        ? Number(
            (
              (workers.filter((worker) => worker.statusLabel !== '离线').length / workers.length) *
              100
            ).toFixed(2),
          )
        : 100,
    activeAlerts: metrics.overdueOrders,
    closedOrders: metrics.closedOrders,
    todayDispatches: orders.filter((order) => {
      const date = parseDate(order.created_at)
      const today = new Date()
      return (
        date?.getFullYear() === today.getFullYear() &&
        date.getMonth() === today.getMonth() &&
        date.getDate() === today.getDate()
      )
    }).length,
  }
}

function buildApiPerformance(raw: RawPerformanceData): PerformanceOverview {
  const hazardMap = new Map(raw.hazards.map((hazard) => [hazard.id, hazard]))
  const towerMap = new Map(raw.towers.map((tower) => [tower.id, tower]))
  const lineMap = new Map(raw.lines.map((line) => [line.id, line]))
  const workerMap = new Map(raw.workers.map((worker) => [worker.id, worker]))
  const ordersByWorkerId = new Map<string, BackendWorkOrder[]>()

  for (const order of raw.workOrders) {
    if (!order.assigned_worker_id) {
      continue
    }

    const current = ordersByWorkerId.get(order.assigned_worker_id) ?? []
    current.push(order)
    ordersByWorkerId.set(order.assigned_worker_id, current)
  }

  const workers = raw.workers
    .map((worker, index) => buildWorkerRecord(worker, ordersByWorkerId.get(worker.id) ?? [], index))
    .sort(compareWorkers)
    .map((worker, index) => ({ ...worker, rank: index + 1 }))
  const orders = [...raw.workOrders]
    .sort(compareOrders)
    .map((order) =>
      toOrderRecord(order, {
        hazards: hazardMap,
        towers: towerMap,
        lines: lineMap,
        workers: workerMap,
      }),
    )
  const teams = buildTeamRecords(workers)
  const metrics = buildMetrics(workers, raw.workOrders)

  return {
    summary: buildSummary(workers, raw.workOrders, metrics),
    metrics,
    workers,
    teams,
    orders,
    teamOptions: teams.map((team) => team.teamName),
  }
}

async function buildMockPerformance(): Promise<PerformanceOverview> {
  const collaboration = await getCollaborationOverview()
  const workers = collaboration.workers
    .map((worker, index): Omit<PerformanceWorkerRecord, 'rank'> => {
      const workerTasks = collaboration.tasks.filter((task) => task.assignedWorkerIds.includes(worker.id))
      const closedTasks = workerTasks.filter((task) => task.status === '已完成')
      const activeTasks = workerTasks.filter((task) => !['已完成'].includes(task.status))
      const overdueTasks = workerTasks.filter((task) => task.status === '异常')
      const pendingReviewTasks = workerTasks.filter((task) => task.status === '待审核')
      const highRiskTasks = workerTasks.filter((task) => task.riskLevel === 'high')
      const acceptedTasks = workerTasks.filter((task) => task.status !== '待派发')
      const onTimeRate = workerTasks.length > 0
        ? Math.round(
            ((workerTasks.length - overdueTasks.length) / workerTasks.length) * 100,
          )
        : 92
      const acceptanceRate =
        workerTasks.length > 0 ? Math.round((acceptedTasks.length / workerTasks.length) * 100) : 92
      const avgResponseMinutes = workerTasks.length > 0 ? 12 + index * 4 : 0
      const avgClosureHours = closedTasks.length > 0 ? Number((3.6 + index * 0.8).toFixed(1)) : 0
      const score = calculateWorkerScore({
        assignedCount: workerTasks.length,
        closedCount: closedTasks.length,
        acceptedCount: acceptedTasks.length,
        dueCount: workerTasks.length,
        onTimeCount: workerTasks.length - overdueTasks.length,
        overdueCount: overdueTasks.length,
        avgResponseMinutes,
        profileOnTimeRate: onTimeRate,
        highRiskClosedCount: closedTasks.filter((task) => task.riskLevel === 'high').length,
      })
      const latestTask = workerTasks[0]

      return {
        id: worker.id,
        employeeCode: worker.id,
        name: worker.name,
        teamName: worker.team,
        role: worker.role,
        specialty: worker.specialty,
        statusLabel: worker.status,
        grade: getGrade(score),
        score,
        assignedOrderCount: workerTasks.length,
        activeOrderCount: activeTasks.length,
        closedOrderCount: closedTasks.length,
        overdueOrderCount: overdueTasks.length,
        pendingReviewCount: pendingReviewTasks.length,
        highRiskOrderCount: highRiskTasks.length,
        acceptanceRate,
        onTimeRate,
        avgResponseMinutes,
        avgClosureHours,
        loadPercent: worker.loadPercent,
        latestOrderTitle: latestTask?.title ?? '暂无关联工单',
        latestOrderCode: latestTask?.code ?? '--',
        trend: buildTrend(index + 3, score, closedTasks.length),
      }
    })
    .sort(compareWorkers)
    .map((worker, index) => ({ ...worker, rank: index + 1 }))
  const orders = collaboration.tasks.map((task): PerformanceOrderRecord => ({
    id: task.id,
    code: task.code,
    title: task.title,
    statusText: task.status,
    slaStatus: task.status === '异常' ? '逾期' : task.status === '已完成' ? '达标' : '跟踪中',
    riskLevel: task.riskLevel,
    priority: task.priority,
    workerName: task.ownerName,
    teamName:
      collaboration.workers.find((worker) => task.assignedWorkerIds.includes(worker.id))?.team ??
      '未分组',
    lineName: task.lineName,
    towerName: task.towerName,
    locationText: task.location,
    responseMinutes: task.status === '待派发' ? null : 10 + task.urgeCount * 8,
    closureHours: task.status === '已完成' ? 4.2 : null,
    progress: task.progress,
    dispatchedAt: task.createdAt,
    dueAt: task.dueAt,
    updatedAt: task.createdAt,
  }))
  const teams = buildTeamRecords(workers)
  const metrics: PerformanceMetrics = {
    workerCount: workers.length,
    activeOrders: orders.filter((order) => !['已完成'].includes(order.statusText)).length,
    closedOrders: orders.filter((order) => order.statusText === '已完成').length,
    overdueOrders: orders.filter((order) => order.slaStatus === '逾期').length,
    highRiskOrders: orders.filter((order) => order.riskLevel === 'high').length,
    avgScore: Math.round(average(workers.map((worker) => worker.score))),
    onTimeRate: Math.round(average(workers.map((worker) => worker.onTimeRate))),
    avgResponseMinutes: Math.round(average(workers.map((worker) => worker.avgResponseMinutes))),
    avgClosureHours: average(workers.map((worker) => worker.avgClosureHours).filter(Boolean)),
  }

  return {
    summary: {
      equipmentCount: workers.length,
      safeHours: 128640,
      onlineRate: collaboration.summary.onlineRate,
      activeAlerts: metrics.overdueOrders,
      closedOrders: metrics.closedOrders,
      todayDispatches: metrics.activeOrders,
    },
    metrics,
    workers,
    teams,
    orders,
    teamOptions: teams.map((team) => team.teamName),
  }
}

export async function getPerformanceOverview(): Promise<PerformanceOverview> {
  if (mockApiEnabled) {
    await delay(120)
    return clone(await buildMockPerformance())
  }

  const now = Date.now()
  if (cachedPerformance && cachedPerformance.expiresAt > now) {
    return cachedPerformance.data
  }

  const data = buildApiPerformance(await fetchRawPerformance())
  cachedPerformance = { data, expiresAt: now + CACHE_TTL_MS }
  return data
}
