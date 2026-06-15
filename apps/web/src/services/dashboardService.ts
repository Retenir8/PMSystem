import { dashboardOverview, towerDetails } from '../mocks/dashboard'
import { apiGet, apiPost, mockApiEnabled, resolveBackendAssetUrl } from './apiClient'
import type {
  BackendHazard,
  BackendLine,
  BackendRiskLevel,
  BackendTower,
  BackendWorker,
  BackendWorkerStatus,
  BackendWorkOrder,
  BackendWorkOrderCreate,
  BackendWorkOrderStatus,
} from './backendTypes'
import type {
  AlertAgentOutput,
  AlertFactor,
  AlertRecord,
  DashboardOverview,
  DispatchRequest,
  DispatchResult,
  DispatchStaff,
  RiskLevel,
  StaffStatus,
  TowerDetail,
  TowerNode,
  TowerStatus,
  WeatherSnapshot,
  WeatherTrendPoint,
} from './types'

interface RawDashboardData {
  lines: BackendLine[]
  towers: BackendTower[]
  hazards: BackendHazard[]
  workers: BackendWorker[]
  workOrders: BackendWorkOrder[]
}

const CACHE_TTL_MS = 5_000
let cachedRawDashboard: { data: RawDashboardData; expiresAt: number } | null = null
let cachedOverview: { data: DashboardOverview; expiresAt: number } | null = null

const activeHazardStatuses = new Set<BackendHazard['status']>([
  'reported',
  'analyzing',
  'dispatched',
  'in_progress',
  'pending_review',
])

const riskRank: Record<BackendRiskLevel, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
}

const hazardTypeLabels: Record<string, string> = {
  bird_nest: '鸟巢隐患',
  foreign_object: '异物悬挂',
  insulator_damage: '绝缘子破损',
  tree_clearance: '树线距离不足',
  foundation_settlement: '基础沉降',
  foundation_erosion: '基础冲刷',
  connector_hotspot: '接头发热',
  unknown: '待识别隐患',
}

const workOrderStatusLabels: Record<BackendWorkOrderStatus, string> = {
  pending_accept: '待接单',
  in_progress: '执行中',
  pending_review: '待审核',
  closed: '已闭环',
  reopened: '已重开',
  cancelled: '已取消',
}

function delay(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

function clone<T>(value: T): T {
  return structuredClone(value)
}

function isActiveHazard(hazard: BackendHazard) {
  return activeHazardStatuses.has(hazard.status)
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

function deriveTowerStatus(riskLevel: RiskLevel): TowerStatus {
  if (riskLevel === 'high') {
    return 'critical'
  }

  if (riskLevel === 'medium') {
    return 'warning'
  }

  return 'normal'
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

function compareHazardsByPriority(left: BackendHazard, right: BackendHazard) {
  const riskDelta =
    (riskRank[right.risk_level ?? 'low'] ?? 0) -
    (riskRank[left.risk_level ?? 'low'] ?? 0)

  if (riskDelta !== 0) {
    return riskDelta
  }

  return Date.parse(right.captured_at) - Date.parse(left.captured_at)
}

function getTowerName(tower: BackendTower | undefined) {
  return tower?.tower_name ?? tower?.tower_code ?? '未知塔位'
}

function getLineName(line: BackendLine | undefined, tower: BackendTower) {
  if (line) {
    return `${line.voltage_level}kV ${line.line_name}`
  }

  return `${tower.voltage_level}kV ${tower.jurisdiction ?? '未分区线路'}`
}

function formatTimestamp(value: string | null | undefined) {
  if (!value) {
    return '--:--:--'
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return '--:--:--'
  }

  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)
}

function buildLocation(tower: BackendTower | undefined, hazard: BackendHazard) {
  if (tower) {
    return `${tower.jurisdiction ?? '未分区'} · ${getTowerName(tower)}`
  }

  if (hazard.latitude !== null && hazard.longitude !== null) {
    return `坐标 ${hazard.latitude.toFixed(4)}, ${hazard.longitude.toFixed(4)}`
  }

  return '待定位隐患点'
}

function getHazardTitle(hazard: BackendHazard) {
  return hazard.title ?? hazardTypeLabels[hazard.hazard_type] ?? hazard.hazard_type
}

function getHazardDiagnosis(hazard: BackendHazard) {
  return (
    readString(hazard.fusion_context, 'agent_a_summary') ??
    readString(hazard.fusion_context, 'diagnosis') ??
    readString(hazard.edge_raw_result, 'summary') ??
    hazard.description ??
    '已接收隐患记录，等待智能分析补全诊断建议。'
  )
}

function normalizeConfidence(value: number | null | undefined, fallback = 82) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback
  }

  return Math.max(1, Math.min(99, Math.round(value <= 1 ? value * 100 : value)))
}

function toneByRiskScore(score: number | null): AlertFactor['tone'] {
  if (score === null) {
    return 'info'
  }

  if (score >= 80) {
    return 'danger'
  }

  if (score >= 55) {
    return 'warning'
  }

  return 'success'
}

function stringifyList(value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item))
      .filter(Boolean)
      .join('；')
  }

  return typeof value === 'string' && value.trim() ? value : ''
}

function formatHazardType(value: string) {
  return hazardTypeLabels[value] ?? value
}

function formatWorkOrderStatus(status: BackendWorkOrderStatus) {
  return workOrderStatusLabels[status]
}

function formatNearestWorkers(value: unknown): string {
  if (!Array.isArray(value)) {
    return ''
  }

  return value
    .map((item, index) => {
      if (!item || typeof item !== 'object') {
        return ''
      }

      const record = item as Record<string, unknown>
      const employeeCode = typeof record.employee_code === 'string' ? record.employee_code : `候选人员${index + 1}`
      const distance = typeof record.distance_meters === 'number' ? `约 ${Math.round(record.distance_meters)} 米` : '距离待计算'
      return `${employeeCode}（${distance}）`
    })
    .filter(Boolean)
    .join('；')
}

function buildAffectedRange(hazard: BackendHazard) {
  const range =
    readString(hazard.fusion_context, 'affected_range') ??
    readString(hazard.edge_raw_result, 'affected_range')

  if (range) {
    return range
  }

  return hazard.tower_id ? '塔身、横担与导线周边重点区域' : '待定位隐患影响范围'
}

function buildEnvironmentFactors(hazard: BackendHazard): AlertFactor[] {
  const weather = toWeatherSnapshot(hazard)
  const riskScore = readNumber(hazard.fusion_context, 'risk_score')
  const confidence = normalizeConfidence(hazard.confidence_score, 80)

  return [
    { label: '天气', value: weather.weatherLabel, tone: weather.warningLabel ? 'warning' : 'info' },
    { label: '温度', value: `${weather.temperatureC}°C`, tone: 'info' },
    {
      label: '湿度',
      value: `${weather.humidity}%`,
      tone: weather.humidity >= 85 ? 'warning' : 'info',
    },
    {
      label: '风速',
      value: `${weather.windSpeed} 米/秒`,
      tone: weather.windSpeed >= 11 ? 'danger' : weather.windSpeed >= 8 ? 'warning' : 'success',
    },
    {
      label: '融合风险分',
      value: riskScore === null ? '--' : `${riskScore} / 100`,
      tone: toneByRiskScore(riskScore),
    },
    { label: '模型置信度', value: `${confidence}%`, tone: confidence >= 85 ? 'success' : 'info' },
  ]
}

function buildAgentOutputs(
  hazard: BackendHazard,
  workOrder?: BackendWorkOrder,
): AlertAgentOutput[] {
  const weather = toWeatherSnapshot(hazard)
  const riskScore = readNumber(hazard.fusion_context, 'risk_score')
  const agentReasoning = workOrder?.agent_reasoning ?? {}
  const dispatchContext = workOrder?.dispatch_context ?? {}
  const toolsRequired = stringifyList(agentReasoning.tools_required)
  const precautions = stringifyList(agentReasoning.precautions)
  const hazardKnowledgeAdvice = readString(hazard.fusion_context, 'knowledge_advice')
  const hazardKnowledgeTools = stringifyList(hazard.fusion_context.knowledge_tools)
  const hazardKnowledgeSafetyNotes = readString(hazard.fusion_context, 'knowledge_safety_notes')

  return [
    {
      id: `${hazard.id}-agent-a`,
      agentName: '风险研判智能体',
      role: '图像、天气与台账融合',
      status: '已完成',
      confidence: normalizeConfidence(hazard.confidence_score, 84),
      conclusion:
        readString(agentReasoning, 'agent_a_risk_analysis') ??
        readString(hazard.fusion_context, 'agent_a_summary') ??
        getHazardDiagnosis(hazard),
      recommendation:
        readString(hazard.fusion_context, 'agent_a_recommendation') ??
        '结合缺陷位置、线路等级和环境扰动，建议按当前风险等级进入处置或复核流程。',
      evidence: [
        getHazardTitle(hazard),
        weather.warningLabel ?? weather.weatherLabel,
        riskScore === null ? '融合风险分待补全' : `融合风险分 ${riskScore}`,
      ],
      updatedAt: formatTimestamp(hazard.updated_at ?? hazard.captured_at),
    },
    {
      id: `${hazard.id}-agent-b`,
      agentName: '知识检索智能体',
      role: '规程、案例与工具匹配',
      status: readString(agentReasoning, 'agent_b_advice') || hazardKnowledgeAdvice ? '已完成' : '待补全',
      confidence: 82,
      conclusion:
        readString(agentReasoning, 'agent_b_advice') ??
        hazardKnowledgeAdvice ??
        '等待知识库返回规程条款和历史案例匹配结果。',
      recommendation:
        toolsRequired || precautions || hazardKnowledgeTools || hazardKnowledgeSafetyNotes
          ? [
              toolsRequired || hazardKnowledgeTools ? `工具：${toolsRequired || hazardKnowledgeTools}` : '',
              precautions || hazardKnowledgeSafetyNotes ? `注意：${precautions || hazardKnowledgeSafetyNotes}` : '',
            ]
              .filter(Boolean)
              .join('；')
          : '补齐处置工具、作业安全要求和复拍材料清单。',
      evidence: [
        formatHazardType(hazard.hazard_type),
        weather.warningLabel ?? '无极端天气高亮',
        toolsRequired
          ? `工具清单：${toolsRequired}`
          : hazardKnowledgeTools || '工具清单待确认',
      ],
      updatedAt: formatTimestamp(workOrder?.updated_at ?? hazard.updated_at),
    },
    {
      id: `${hazard.id}-agent-c`,
      agentName: '调度派单智能体',
      role: '人员、路径与时限匹配',
      status: workOrder ? '已生成建议' : '待派单',
      confidence: workOrder ? 86 : 72,
      conclusion:
        readString(dispatchContext, 'dispatch_reason') ??
        readString(hazard.fusion_context, 'dispatch_suggestion') ??
        '当前预警尚未形成正式工单，等待调度台确认人员与处置时限。',
      recommendation:
        workOrder?.work_order_code
          ? `关联工单 ${workOrder.work_order_code}，按「${formatWorkOrderStatus(workOrder.status)}」状态继续跟踪。`
          : '优先匹配最近待命人员，超过阈值未响应时升级督办。',
      evidence: [
        workOrder?.location_text ?? '位置由预警点位推导',
        formatNearestWorkers(dispatchContext.nearest_workers) || '最近人员待计算',
        workOrder?.due_at ? `截止 ${formatTimestamp(workOrder.due_at)}` : '时限待生成',
      ],
      updatedAt: formatTimestamp(workOrder?.updated_at ?? hazard.updated_at),
    },
    {
      id: `${hazard.id}-agent-d`,
      agentName: '审核复核智能体',
      role: '闭环材料与反馈复核',
      status: workOrder ? '跟踪中' : '等待工单',
      confidence: workOrder ? 80 : 68,
      conclusion:
        readString(dispatchContext, 'review_explanation') ??
        '将根据处置后影像、现场说明和安全确认材料判断是否闭环。',
      recommendation:
        '导出报告时保留风险研判、天气因素、调度建议和现场证据，便于人工复核追溯。',
      evidence: [
        workOrder?.status ? `工单状态：${formatWorkOrderStatus(workOrder.status)}` : '尚未派发工单',
        '处置前影像已纳入',
        '处置后材料等待上传',
      ],
      updatedAt: formatTimestamp(workOrder?.updated_at ?? hazard.updated_at),
    },
  ]
}

function getDatasetAlertImageUrl(hazard: BackendHazard): string | null {
  const keyword = [
    hazard.hazard_type,
    hazard.title,
    hazard.description,
    readString(hazard.edge_raw_result, 'hazard_type'),
    readString(hazard.edge_raw_result, 'label'),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  if (/bird|nest|niao|nh|鸟/.test(keyword)) {
    return '/alert-placeholders/alert-bird-risk.jpg'
  }

  if (/foreign|object|daoxianyiwu|异物/.test(keyword)) {
    return '/alert-placeholders/alert-foreign-object.jpg'
  }

  if (/ice|icing|覆冰/.test(keyword)) {
    return '/alert-placeholders/alert-ice-covered.jpg'
  }

  if (/fire|smoke|shanhuo|yanwu|山火|烟/.test(keyword)) {
    return '/alert-placeholders/alert-fire.jpg'
  }

  if (/insulator|connector|hotspot|equipment|绝缘子|金具|温升/.test(keyword)) {
    return '/alert-placeholders/alert-equipment.jpg'
  }

  return null
}

function shouldPreferDatasetImage(path: string | null | undefined) {
  return !path || path.includes('/static/uploads/jinan/')
}

function createFallbackInspectionImage(title: string, riskLevel: RiskLevel) {
  const tone = riskLevel === 'high' ? '#ff5d73' : riskLevel === 'medium' ? '#ffb74a' : '#49f0a5'
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480">
      <rect width="800" height="480" fill="#f7fffc"/>
      <rect x="42" y="42" width="716" height="396" rx="18" fill="${tone}" fill-opacity="0.12" stroke="${tone}" stroke-opacity="0.55"/>
      <g stroke="rgba(13,148,136,0.18)" stroke-width="1">
        <path d="M0 130h800M0 220h800M0 310h800"/>
        <path d="M140 0v480M320 0v480M500 0v480M680 0v480"/>
      </g>
      <polyline points="84,322 204,214 280,248 408,168 510,202 640,142 734,178" fill="none" stroke="rgba(20,184,166,0.65)" stroke-width="4"/>
      <circle cx="520" cy="200" r="18" fill="none" stroke="${tone}" stroke-width="4"/>
      <circle cx="520" cy="200" r="72" fill="none" stroke="${tone}" stroke-opacity="0.28" stroke-width="2"/>
      <path d="M520 110v180M430 200h180" stroke="${tone}" stroke-width="2" stroke-dasharray="12 8"/>
      <text x="74" y="96" fill="#173b38" font-size="30" font-family="sans-serif">${title}</text>
      <text x="74" y="130" fill="#0f766e" font-size="18" font-family="sans-serif">巡检影像占位 · 智能标注视图</text>
      <text x="560" y="378" fill="${tone}" font-size="18" font-family="sans-serif">锁定缺陷区域</text>
    </svg>
  `

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`
}

function toAlertRecord(
  hazard: BackendHazard,
  towerMap: Map<string, BackendTower>,
  workOrder?: BackendWorkOrder,
): AlertRecord {
  const riskLevel = normalizeRisk(hazard.risk_level)
  const tower = hazard.tower_id ? towerMap.get(hazard.tower_id) : undefined
  const backendImageUrl = resolveBackendAssetUrl(hazard.primary_image_url)
  const datasetImageUrl = getDatasetAlertImageUrl(hazard)
  const svgImageUrl = createFallbackInspectionImage(getHazardTitle(hazard), riskLevel)
  const imageFallbackUrl = datasetImageUrl ?? svgImageUrl
  const imageUrl =
    shouldPreferDatasetImage(hazard.primary_image_url) && datasetImageUrl
      ? datasetImageUrl
      : backendImageUrl ?? imageFallbackUrl

  return {
    id: hazard.id,
    towerId: hazard.tower_id ?? `hazard-${hazard.id}`,
    timestamp: formatTimestamp(hazard.captured_at ?? hazard.created_at),
    location: buildLocation(tower, hazard),
    riskLevel,
    title: getHazardTitle(hazard),
    diagnosis: getHazardDiagnosis(hazard),
    imageUrl,
    imageFallbackUrl,
    source: hazard.source,
    confidence: normalizeConfidence(hazard.confidence_score, riskLevel === 'high' ? 88 : 78),
    affectedRange: buildAffectedRange(hazard),
    weatherSnapshot: toWeatherSnapshot(hazard),
    environmentFactors: buildEnvironmentFactors(hazard),
    agentOutputs: buildAgentOutputs(hazard, workOrder),
  }
}

function buildPositionProjector(towers: BackendTower[]) {
  const locatedTowers = towers.filter(
    (tower) =>
      typeof tower.latitude === 'number' &&
      Number.isFinite(tower.latitude) &&
      typeof tower.longitude === 'number' &&
      Number.isFinite(tower.longitude),
  )

  const latitudes = locatedTowers.map((tower) => tower.latitude as number)
  const longitudes = locatedTowers.map((tower) => tower.longitude as number)
  const minLatitude = Math.min(...latitudes)
  const maxLatitude = Math.max(...latitudes)
  const minLongitude = Math.min(...longitudes)
  const maxLongitude = Math.max(...longitudes)
  const latitudeRange = maxLatitude - minLatitude || 1
  const longitudeRange = maxLongitude - minLongitude || 1

  return (tower: BackendTower, index: number, total: number) => {
    if (locatedTowers.length >= 2 && tower.latitude !== null && tower.longitude !== null) {
      return {
        x: 8 + ((tower.longitude - minLongitude) / longitudeRange) * 84,
        y: 76 - ((tower.latitude - minLatitude) / latitudeRange) * 58,
      }
    }

    return {
      x: 10 + (index / Math.max(total - 1, 1)) * 80,
      y: 58 - Math.sin(index * 0.9) * 12,
    }
  }
}

function compareTowersByMapOrder(left: BackendTower, right: BackendTower) {
  if (left.longitude !== null && right.longitude !== null) {
    return left.longitude - right.longitude
  }

  return left.tower_code.localeCompare(right.tower_code, 'zh-CN')
}

function toTowerNode(
  tower: BackendTower,
  index: number,
  total: number,
  lineMap: Map<string, BackendLine>,
  hazardsByTowerId: Map<string, BackendHazard[]>,
  projectPosition: ReturnType<typeof buildPositionProjector>,
): TowerNode {
  const topHazard = hazardsByTowerId.get(tower.id)?.[0]
  const riskLevel = normalizeRisk(topHazard?.risk_level)

  return {
    id: tower.id,
    name: getTowerName(tower),
    status: deriveTowerStatus(riskLevel),
    riskLevel,
    position: projectPosition(tower, index, total),
    coordinates:
      tower.latitude !== null && tower.longitude !== null
        ? { latitude: tower.latitude, longitude: tower.longitude }
        : undefined,
    lineName: getLineName(lineMap.get(tower.line_id), tower),
  }
}

function mapWorkerStatus(status: BackendWorkerStatus): StaffStatus {
  if (status === 'idle') {
    return '待命'
  }

  if (status === 'rest') {
    return '休整'
  }

  if (status === 'offline') {
    return '离线'
  }

  return '作业中'
}

function distanceKmBetween(
  from: { latitude: number | null; longitude: number | null },
  to: { latitude: number | null; longitude: number | null } | null,
) {
  if (
    from.latitude === null ||
    from.longitude === null ||
    to?.latitude === null ||
    to?.longitude === null ||
    to === null
  ) {
    return 0
  }

  const earthRadiusKm = 6371
  const latDelta = ((to.latitude - from.latitude) * Math.PI) / 180
  const lngDelta = ((to.longitude - from.longitude) * Math.PI) / 180
  const fromLat = (from.latitude * Math.PI) / 180
  const toLat = (to.latitude * Math.PI) / 180
  const haversine =
    Math.sin(latDelta / 2) ** 2 +
    Math.cos(fromLat) * Math.cos(toLat) * Math.sin(lngDelta / 2) ** 2

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

function toDispatchStaff(worker: BackendWorker, focusTower: BackendTower | null): DispatchStaff {
  const distanceKm = distanceKmBetween(worker, focusTower)
  const status = mapWorkerStatus(worker.status)

  return {
    id: worker.id,
    name: worker.name,
    distanceKm: Number(distanceKm.toFixed(1)),
    status,
    specialty: worker.specialty ?? worker.role_label ?? worker.team_name ?? '综合运维',
    etaMinutes: status === '待命' ? Math.max(8, Math.round(distanceKm * 5)) : 0,
  }
}

function toWeatherSnapshot(hazard: BackendHazard | null): WeatherSnapshot {
  const weatherContext = hazard?.weather_context ?? {}
  const windScale = readNumber(weatherContext, 'wind_scale')

  return {
    temperatureC: readNumber(weatherContext, 'temp') ?? 24,
    humidity: readNumber(weatherContext, 'humidity') ?? 72,
    windSpeed: windScale ? Math.round(windScale * 1.7) : 6,
    windDirection: readString(weatherContext, 'wind_direction') ?? '偏东南风',
    weatherLabel: readString(weatherContext, 'weather_desc') ?? '环境感知正常',
    warningLabel:
      readString(weatherContext, 'warning_label') ??
      (windScale && windScale >= 6 ? '大风天气关注' : undefined),
  }
}

function toWeatherTrend(hazard: BackendHazard | null): WeatherTrendPoint[] {
  const weather = toWeatherSnapshot(hazard)
  const baseRisk =
    readNumber(hazard?.fusion_context, 'risk_score') ??
    (hazard?.risk_level ? riskRank[hazard.risk_level] * 22 : 42)
  const labels = ['00时', '04时', '08时', '12时', '16时', '20时']

  return labels.map((label, index) => {
    const wave = Math.sin(index * 0.9) * 7
    const riskIndex = Math.max(12, Math.min(96, Math.round(baseRisk - 16 + index * 4 + wave)))

    return {
      label,
      temperature: weather.temperatureC + Math.round(Math.sin(index) * 2),
      humidity: Math.max(35, Math.min(96, weather.humidity - 8 + index * 2)),
      windSpeed: Math.max(1, weather.windSpeed - 4 + index),
      riskIndex,
    }
  })
}

function isToday(dateValue: string | null | undefined) {
  if (!dateValue) {
    return false
  }

  const date = new Date(dateValue)
  const today = new Date()

  return (
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate()
  )
}

function hasAgentReasoning(order: BackendWorkOrder) {
  return Boolean(
    readString(order.agent_reasoning, 'agent_a_risk_analysis') ||
      readString(order.agent_reasoning, 'agent_b_advice') ||
      readString(order.dispatch_context, 'dispatch_reason') ||
      readString(order.dispatch_context, 'source') === 'agent-workflow' ||
      order.work_order_code?.startsWith('WO-AI-'),
  )
}

function shouldPreferWorkOrder(candidate: BackendWorkOrder, current: BackendWorkOrder | undefined) {
  if (!current) {
    return true
  }

  const candidateHasAgent = hasAgentReasoning(candidate)
  const currentHasAgent = hasAgentReasoning(current)
  if (candidateHasAgent !== currentHasAgent) {
    return candidateHasAgent
  }

  return Date.parse(candidate.updated_at) > Date.parse(current.updated_at)
}

async function fetchRawDashboard(): Promise<RawDashboardData> {
  const now = Date.now()
  if (cachedRawDashboard && cachedRawDashboard.expiresAt > now) {
    return cachedRawDashboard.data
  }

  const [lines, towers, hazards, workers, workOrders] = await Promise.all([
    apiGet<BackendLine[]>('/lines?limit=200'),
    apiGet<BackendTower[]>('/towers?limit=200'),
    apiGet<BackendHazard[]>('/hazards?limit=200'),
    apiGet<BackendWorker[]>('/workers?limit=200'),
    apiGet<BackendWorkOrder[]>('/work-orders?limit=200'),
  ])

  const data = { lines, towers, hazards, workers, workOrders }
  cachedRawDashboard = { data, expiresAt: now + CACHE_TTL_MS }

  return data
}

function buildOverview(raw: RawDashboardData): DashboardOverview {
  const towerMap = new Map(raw.towers.map((tower) => [tower.id, tower]))
  const lineMap = new Map(raw.lines.map((line) => [line.id, line]))
  const activeHazards = raw.hazards
    .filter(isActiveHazard)
    .sort(compareHazardsByPriority)
  const hazardsByTowerId = new Map<string, BackendHazard[]>()
  const workOrdersByHazardId = new Map<string, BackendWorkOrder>()

  for (const hazard of activeHazards) {
    if (!hazard.tower_id) {
      continue
    }

    const current = hazardsByTowerId.get(hazard.tower_id) ?? []
    current.push(hazard)
    hazardsByTowerId.set(hazard.tower_id, current)
  }

  for (const order of raw.workOrders) {
    const current = workOrdersByHazardId.get(order.hazard_id)
    if (shouldPreferWorkOrder(order, current)) {
      workOrdersByHazardId.set(order.hazard_id, order)
    }
  }

  const sortedTowers = [...raw.towers].sort(compareTowersByMapOrder)
  const projectPosition = buildPositionProjector(sortedTowers)
  const focusHazard = activeHazards[0] ?? null
  const focusTower = focusHazard?.tower_id ? towerMap.get(focusHazard.tower_id) ?? null : null

  return {
    summary: {
      equipmentCount: raw.towers.length,
      safeHours: 128640,
      onlineRate:
        raw.workers.length > 0
          ? Number(
              (
                (raw.workers.filter((worker) => worker.status !== 'offline').length /
                  raw.workers.length) *
                100
              ).toFixed(2),
            )
          : 100,
      activeAlerts: activeHazards.length,
      closedOrders: raw.workOrders.filter((order) => order.status === 'closed').length,
      todayDispatches: raw.workOrders.filter((order) => isToday(order.created_at)).length,
    },
    alerts: activeHazards.map((hazard) =>
      toAlertRecord(hazard, towerMap, workOrdersByHazardId.get(hazard.id)),
    ),
    towers: sortedTowers.map((tower, index) =>
      toTowerNode(
        tower,
        index,
        sortedTowers.length,
        lineMap,
        hazardsByTowerId,
        projectPosition,
      ),
    ),
    weatherSeries: toWeatherTrend(focusHazard),
    staff: raw.workers
      .map((worker) => toDispatchStaff(worker, focusTower))
      .sort((left, right) => left.distanceKm - right.distanceKm),
  }
}

async function getApiOverview(): Promise<DashboardOverview> {
  const now = Date.now()
  if (cachedOverview && cachedOverview.expiresAt > now) {
    return cachedOverview.data
  }

  const raw = await fetchRawDashboard()
  const overview = buildOverview(raw)
  cachedOverview = { data: overview, expiresAt: now + CACHE_TTL_MS }

  return overview
}

async function getApiTowerDetail(towerId: string): Promise<TowerDetail> {
  const [raw, tower] = await Promise.all([
    fetchRawDashboard(),
    apiGet<BackendTower>(`/towers/${towerId}`),
  ])
  const overview = buildOverview({
    ...raw,
    towers: raw.towers.some((item) => item.id === tower.id)
      ? raw.towers.map((item) => (item.id === tower.id ? tower : item))
      : [...raw.towers, tower],
  })
  const hazardsForTower = raw.hazards
    .filter((hazard) => hazard.tower_id === towerId)
    .sort(compareHazardsByPriority)
  const topHazard = hazardsForTower[0] ?? null
  const towerNode =
    overview.towers.find((item) => item.id === towerId) ??
    buildOverview({ ...raw, towers: [tower] }).towers[0]

  return {
    tower: towerNode,
    weather: toWeatherSnapshot(topHazard),
    recentTrend: toWeatherTrend(topHazard),
  }
}

export async function getBackendDashboardOverview(): Promise<DashboardOverview> {
  return getApiOverview()
}

export async function getBackendTowerDetail(towerId: string): Promise<TowerDetail> {
  return getApiTowerDetail(towerId)
}

export async function getDashboardOverview(): Promise<DashboardOverview> {
  if (mockApiEnabled) {
    await delay(280)
    return clone(dashboardOverview)
  }

  return getApiOverview()
}

export async function getTowerDetail(towerId: string): Promise<TowerDetail> {
  if (mockApiEnabled) {
    await delay(220)

    const detail = towerDetails[towerId]
    if (!detail) {
      throw new Error(`Tower detail not found: ${towerId}`)
    }

    return clone(detail)
  }

  return getApiTowerDetail(towerId)
}

export async function createDispatchTask(
  payload: DispatchRequest,
): Promise<DispatchResult> {
  if (mockApiEnabled) {
    await delay(460)

    const suffix = Math.random().toString().slice(2, 8)
    return {
      taskId: `WO-${suffix}`,
      status: 'success',
      message: `工单已派发，任务摘要：${payload.summary}`,
    }
  }

  const hazard = await apiGet<BackendHazard>(`/hazards/${payload.alertId}`)
  const requestPayload: BackendWorkOrderCreate = {
    hazard_id: payload.alertId,
    assigned_worker_id: payload.assigneeId,
    title: payload.summary,
    summary: payload.summary,
    final_risk_level: hazard.risk_level ?? 'medium',
    location_text: toAlertRecord(hazard, new Map()).location,
    agent_reasoning: {
      hazard_type: hazard.hazard_type,
      confidence_score: hazard.confidence_score,
      diagnosis: getHazardDiagnosis(hazard),
    },
    dispatch_context: {
      tower_id: payload.towerId,
      assignee_id: payload.assigneeId,
      source: 'web-dashboard',
    },
  }

  const result = await apiPost<BackendWorkOrder, BackendWorkOrderCreate>(
    '/work-orders',
    requestPayload,
  )
  cachedOverview = null
  cachedRawDashboard = null

  return {
    taskId: result.id,
    status: 'success',
    message: `工单已派发，编号：${result.work_order_code ?? result.id}`,
  }
}
