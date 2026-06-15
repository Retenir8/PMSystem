import { dashboardOverview } from '../mocks/dashboard'
import { apiGet, mockApiEnabled } from './apiClient'
import type {
  BackendHazard,
  BackendLine,
  BackendRiskLevel,
  BackendTower,
  BackendWorkOrder,
} from './backendTypes'
import type { DashboardSummary, RiskLevel, TowerNode } from './types'

export type EquipmentStatus = '在线' | '关注' | '检修中' | '离线'

export interface EquipmentLedgerRecord {
  id: string
  towerCode: string
  towerName: string
  lineName: string
  lineCode: string
  voltageLevel: number
  jurisdiction: string
  coordinates: {
    latitude: number | null
    longitude: number | null
  }
  riskLevel: RiskLevel
  riskScore: number
  status: EquipmentStatus
  activeHazardCount: number
  openWorkOrderCount: number
  latestHazardTitle: string
  latestInspectionAt: string
  lastMaintenanceAt: string
  nextInspectionAt: string
  ownerTeam: string
  maintenanceLevel: string
  terrainType: string
  routeOrder: number | null
  healthIndex: number
  riskFactors: string[]
}

export interface EquipmentLedgerOverview {
  summary: DashboardSummary
  records: EquipmentLedgerRecord[]
  lineOptions: string[]
}

interface RawEquipmentLedgerData {
  lines: BackendLine[]
  towers: BackendTower[]
  hazards: BackendHazard[]
  workOrders: BackendWorkOrder[]
}

const CACHE_TTL_MS = 15_000
let cachedLedger: { data: EquipmentLedgerOverview; expiresAt: number } | null = null

const activeHazardStatuses = new Set<BackendHazard['status']>([
  'reported',
  'analyzing',
  'dispatched',
  'in_progress',
  'pending_review',
])

const openWorkOrderStatuses = new Set<BackendWorkOrder['status']>([
  'pending_accept',
  'in_progress',
  'pending_review',
  'reopened',
])

const riskRank: Record<RiskLevel, number> = {
  high: 3,
  medium: 2,
  low: 1,
}

const backendRiskScore: Record<BackendRiskLevel, number> = {
  critical: 96,
  high: 82,
  medium: 58,
  low: 26,
}

const hazardTypeLabels: Record<string, string> = {
  bird_nest: '鸟巢隐患',
  bird_activity: '鸟害活动',
  connector_hotspot: '金具温升',
  damper_shift: '防振锤移位',
  foreign_object: '异物悬挂',
  foundation_erosion: '塔基冲刷',
  foundation_settlement: '基础沉降',
  insulator_damage: '绝缘子破损',
  insulator_pollution: '绝缘子积污',
  tree_clearance: '树障逼近',
  unknown: '待识别隐患',
}

const terrainLabels: Record<string, string> = {
  dense_urban: '密集城区',
  farmland_wetland: '农田湿地',
  mountain_farmland: '山区农田',
  north_city_ring: '北城环网',
  railway_river_crossing: '铁路跨河',
  suburb_hill: '近郊丘陵',
  urban_river_corridor: '城市河道',
}

function delay(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

function clone<T>(value: T): T {
  return structuredClone(value)
}

function readString(
  payload: Record<string, unknown> | null | undefined,
  key: string,
): string | null {
  const value = payload?.[key]
  return typeof value === 'string' && value.trim() ? value : null
}

function readNumber(
  payload: Record<string, unknown> | null | undefined,
  key: string,
): number | null {
  const value = payload?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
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

function parseDate(value: string | null | undefined) {
  if (!value) {
    return null
  }

  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatDateTime(value: string | null | undefined) {
  const date = parseDate(value)
  if (!date) {
    return '暂无记录'
  }

  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function formatDate(value: Date | string | null | undefined) {
  const date = typeof value === 'string' ? parseDate(value) : value
  if (!date) {
    return '待排期'
  }

  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function addDays(date: Date, days: number) {
  const nextDate = new Date(date)
  nextDate.setDate(nextDate.getDate() + days)
  return nextDate
}

function getLatestDate(values: Array<string | null | undefined>) {
  return values
    .map(parseDate)
    .filter((date): date is Date => date !== null)
    .sort((left, right) => right.getTime() - left.getTime())[0]
}

function getLineDisplayName(line: BackendLine | undefined, tower: BackendTower) {
  if (line) {
    return `${line.voltage_level}kV ${line.line_name}`
  }

  return `${tower.voltage_level}kV 未归属线路`
}

function getTowerDisplayName(tower: BackendTower | TowerNode) {
  if ('tower_name' in tower) {
    return tower.tower_name ?? tower.tower_code
  }

  return tower.name
}

function getHazardTitle(hazard: BackendHazard) {
  return hazard.title ?? hazardTypeLabels[hazard.hazard_type] ?? hazard.hazard_type
}

function getRiskScore(hazards: BackendHazard[]) {
  const highestScore = hazards.reduce((score, hazard) => {
    const hazardScore = hazard.risk_level
      ? backendRiskScore[hazard.risk_level]
      : backendRiskScore.low
    const fusionScore = readNumber(hazard.fusion_context, 'risk_score')
    return Math.max(score, fusionScore ?? hazardScore)
  }, 18)

  return Math.min(99, highestScore + Math.max(0, hazards.length - 1) * 4)
}

function getStatus(riskLevel: RiskLevel, openWorkOrderCount: number): EquipmentStatus {
  if (openWorkOrderCount > 0) {
    return '检修中'
  }

  if (riskLevel === 'high' || riskLevel === 'medium') {
    return '关注'
  }

  return '在线'
}

function compareHazards(left: BackendHazard, right: BackendHazard) {
  const riskDelta = riskRank[normalizeRisk(right.risk_level)] - riskRank[normalizeRisk(left.risk_level)]
  if (riskDelta !== 0) {
    return riskDelta
  }

  return (
    (parseDate(right.captured_at)?.getTime() ?? 0) -
    (parseDate(left.captured_at)?.getTime() ?? 0)
  )
}

function compareRecords(left: EquipmentLedgerRecord, right: EquipmentLedgerRecord) {
  const riskDelta = riskRank[right.riskLevel] - riskRank[left.riskLevel]
  if (riskDelta !== 0) {
    return riskDelta
  }

  const scoreDelta = right.riskScore - left.riskScore
  if (scoreDelta !== 0) {
    return scoreDelta
  }

  return right.latestInspectionAt.localeCompare(left.latestInspectionAt, 'zh-CN')
}

function buildSummary(records: EquipmentLedgerRecord[], workOrders: BackendWorkOrder[]): DashboardSummary {
  const activeAlerts = records.reduce((sum, record) => sum + record.activeHazardCount, 0)
  const onlineCount = records.filter((record) => record.status !== '离线').length
  const today = new Date()

  return {
    equipmentCount: records.length,
    safeHours: 128640,
    onlineRate: records.length > 0 ? Number(((onlineCount / records.length) * 100).toFixed(2)) : 100,
    activeAlerts,
    closedOrders: workOrders.filter((order) => order.status === 'closed').length,
    todayDispatches: workOrders.filter((order) => {
      const date = parseDate(order.created_at)
      return (
        date?.getFullYear() === today.getFullYear() &&
        date.getMonth() === today.getMonth() &&
        date.getDate() === today.getDate()
      )
    }).length,
  }
}

async function fetchRawLedger(): Promise<RawEquipmentLedgerData> {
  const [lines, towers, hazards, workOrders] = await Promise.all([
    apiGet<BackendLine[]>('/lines?limit=200'),
    apiGet<BackendTower[]>('/towers?limit=200'),
    apiGet<BackendHazard[]>('/hazards?limit=200'),
    apiGet<BackendWorkOrder[]>('/work-orders?limit=200'),
  ])

  return { lines, towers, hazards, workOrders }
}

function buildApiLedger(raw: RawEquipmentLedgerData): EquipmentLedgerOverview {
  const lineMap = new Map(raw.lines.map((line) => [line.id, line]))
  const hazardsByTowerId = new Map<string, BackendHazard[]>()

  for (const hazard of raw.hazards.filter((item) => activeHazardStatuses.has(item.status))) {
    if (!hazard.tower_id) {
      continue
    }

    const current = hazardsByTowerId.get(hazard.tower_id) ?? []
    current.push(hazard)
    hazardsByTowerId.set(hazard.tower_id, current)
  }

  const workOrdersByHazardId = new Map<string, BackendWorkOrder[]>()
  for (const order of raw.workOrders.filter((item) => openWorkOrderStatuses.has(item.status))) {
    const current = workOrdersByHazardId.get(order.hazard_id) ?? []
    current.push(order)
    workOrdersByHazardId.set(order.hazard_id, current)
  }

  const records = raw.towers
    .map((tower): EquipmentLedgerRecord => {
      const line = lineMap.get(tower.line_id)
      const activeHazards = [...(hazardsByTowerId.get(tower.id) ?? [])].sort(compareHazards)
      const latestHazard = activeHazards[0] ?? null
      const riskLevel = latestHazard ? normalizeRisk(latestHazard.risk_level) : 'low'
      const openWorkOrderCount = activeHazards.reduce(
        (sum, hazard) => sum + (workOrdersByHazardId.get(hazard.id)?.length ?? 0),
        0,
      )
      const riskScore = getRiskScore(activeHazards)
      const latestInspection = getLatestDate([
        latestHazard?.captured_at,
        latestHazard?.created_at,
        tower.updated_at,
      ])
      const latestClosedOrder = raw.workOrders
        .filter((order) => order.status === 'closed')
        .find((order) => activeHazards.some((hazard) => hazard.id === order.hazard_id))
      const terrainType = readString(tower.properties, 'terrain_type') ?? '标准通道'
      const maintenanceLevel = readString(tower.properties, 'maintenance_level') ?? 'B'
      const routeOrder = readNumber(tower.properties, 'route_order')

      return {
        id: tower.id,
        towerCode: tower.tower_code,
        towerName: getTowerDisplayName(tower),
        lineName: getLineDisplayName(line, tower),
        lineCode: line?.line_code ?? '未建档',
        voltageLevel: tower.voltage_level,
        jurisdiction: tower.jurisdiction ?? line?.jurisdiction ?? '未分区',
        coordinates: {
          latitude: tower.latitude,
          longitude: tower.longitude,
        },
        riskLevel,
        riskScore,
        status: getStatus(riskLevel, openWorkOrderCount),
        activeHazardCount: activeHazards.length,
        openWorkOrderCount,
        latestHazardTitle: latestHazard ? getHazardTitle(latestHazard) : '暂无活动隐患',
        latestInspectionAt: formatDateTime(latestInspection?.toISOString()),
        lastMaintenanceAt: formatDate(latestClosedOrder?.closed_at ?? latestClosedOrder?.updated_at),
        nextInspectionAt: formatDate(addDays(latestInspection ?? new Date(), riskLevel === 'high' ? 1 : riskLevel === 'medium' ? 3 : 7)),
        ownerTeam: line?.jurisdiction ?? tower.jurisdiction ?? '属地运检班',
        maintenanceLevel,
        terrainType: terrainLabels[terrainType] ?? terrainType,
        routeOrder,
        healthIndex: Math.max(1, 100 - riskScore),
        riskFactors: activeHazards.length > 0
          ? activeHazards.slice(0, 4).map(getHazardTitle)
          : ['例行巡检正常', `${maintenanceLevel} 级维护`],
      }
    })
    .sort(compareRecords)

  return {
    summary: buildSummary(records, raw.workOrders),
    records,
    lineOptions: Array.from(new Set(records.map((record) => record.lineName))).sort((left, right) =>
      left.localeCompare(right, 'zh-CN'),
    ),
  }
}

function buildMockLedger(): EquipmentLedgerOverview {
  const workOrders: BackendWorkOrder[] = []
  const records = dashboardOverview.towers
    .map((tower, index): EquipmentLedgerRecord => {
      const towerAlerts = dashboardOverview.alerts
        .filter((alert) => alert.towerId === tower.id)
        .sort((left, right) => riskRank[right.riskLevel] - riskRank[left.riskLevel])
      const riskLevel = towerAlerts[0]?.riskLevel ?? tower.riskLevel
      const activeHazardCount = towerAlerts.length
      const riskScore = riskLevel === 'high' ? 88 : riskLevel === 'medium' ? 62 : 24 + (index % 3) * 6
      const lastDate = addDays(new Date(), -index - activeHazardCount)

      return {
        id: tower.id,
        towerCode: tower.name.replace(/\s/g, ''),
        towerName: getTowerDisplayName(tower),
        lineName: tower.lineName,
        lineCode: tower.lineName.split(' ')[1] ?? 'MOCK-LINE',
        voltageLevel: Number.parseInt(tower.lineName, 10) || 220,
        jurisdiction: towerAlerts[0]?.location.split(' · ')[0] ?? '东营示范段',
        coordinates: {
          latitude: tower.coordinates?.latitude ?? null,
          longitude: tower.coordinates?.longitude ?? null,
        },
        riskLevel,
        riskScore,
        status: getStatus(riskLevel, activeHazardCount > 0 ? 1 : 0),
        activeHazardCount,
        openWorkOrderCount: activeHazardCount > 0 ? 1 : 0,
        latestHazardTitle: towerAlerts[0]?.title ?? '暂无活动隐患',
        latestInspectionAt: activeHazardCount > 0 ? towerAlerts[0].timestamp : formatDateTime(lastDate.toISOString()),
        lastMaintenanceAt: formatDate(addDays(lastDate, -18)),
        nextInspectionAt: formatDate(addDays(new Date(), riskLevel === 'high' ? 1 : riskLevel === 'medium' ? 3 : 7)),
        ownerTeam: index % 2 === 0 ? '东营运检一班' : '滨海通道巡检组',
        maintenanceLevel: index % 3 === 0 ? 'A' : 'B',
        terrainType: index % 2 === 0 ? '沿海通道' : '湿地农田',
        routeOrder: index + 1,
        healthIndex: Math.max(1, 100 - riskScore),
        riskFactors: towerAlerts.length > 0
          ? towerAlerts.map((alert) => alert.title)
          : ['例行巡检正常', '在线监测稳定'],
      }
    })
    .sort(compareRecords)

  return {
    summary: buildSummary(records, workOrders),
    records,
    lineOptions: Array.from(new Set(records.map((record) => record.lineName))).sort((left, right) =>
      left.localeCompare(right, 'zh-CN'),
    ),
  }
}

export async function getEquipmentLedgerOverview(): Promise<EquipmentLedgerOverview> {
  if (mockApiEnabled) {
    await delay(240)
    return clone(buildMockLedger())
  }

  const now = Date.now()
  if (cachedLedger && cachedLedger.expiresAt > now) {
    return cachedLedger.data
  }

  const data = buildApiLedger(await fetchRawLedger())
  cachedLedger = { data, expiresAt: now + CACHE_TTL_MS }
  return data
}
