export type RiskLevel = 'high' | 'medium' | 'low'
export type TowerStatus = 'normal' | 'warning' | 'critical'
export type StaffStatus = '待命' | '作业中' | '休整' | '离线'

export interface DashboardSummary {
  equipmentCount: number
  safeHours: number
  onlineRate: number
  activeAlerts: number
  closedOrders: number
  todayDispatches: number
}

export interface TowerNode {
  id: string
  name: string
  status: TowerStatus
  riskLevel: RiskLevel
  position: {
    x: number
    y: number
  }
  coordinates?: {
    latitude: number
    longitude: number
  }
  lineName: string
}

export type AlertFactorTone = 'danger' | 'warning' | 'success' | 'info'

export interface AlertFactor {
  label: string
  value: string
  tone?: AlertFactorTone
}

export interface AlertAgentOutput {
  id: string
  agentName: string
  role: string
  status: string
  confidence: number
  conclusion: string
  recommendation: string
  evidence: string[]
  updatedAt: string
}

export interface AlertRecord {
  id: string
  towerId: string
  timestamp: string
  location: string
  riskLevel: RiskLevel
  title: string
  diagnosis: string
  imageUrl: string
  imageFallbackUrl?: string
  source?: string
  confidence?: number
  affectedRange?: string
  weatherSnapshot?: WeatherSnapshot
  environmentFactors?: AlertFactor[]
  agentOutputs?: AlertAgentOutput[]
}

export interface WeatherTrendPoint {
  label: string
  temperature: number
  humidity: number
  windSpeed: number
  riskIndex: number
}

export interface WeatherSnapshot {
  temperatureC: number
  humidity: number
  windSpeed: number
  windDirection: string
  weatherLabel: string
  warningLabel?: string
}

export interface DispatchStaff {
  id: string
  name: string
  distanceKm: number
  status: StaffStatus
  specialty: string
  etaMinutes: number
}

export interface DispatchTask {
  id: string
  alertId: string
  towerId: string
  assigneeId: string
  summary: string
  status: 'ready' | 'dispatched'
}

export interface DashboardOverview {
  summary: DashboardSummary
  alerts: AlertRecord[]
  towers: TowerNode[]
  weatherSeries: WeatherTrendPoint[]
  staff: DispatchStaff[]
}

export interface TowerDetail {
  tower: TowerNode
  weather: WeatherSnapshot
  recentTrend: WeatherTrendPoint[]
}

export interface DispatchRequest {
  alertId: string
  towerId: string
  assigneeId: string
  summary: string
}

export interface DispatchResult {
  taskId: string
  status: 'success'
  message: string
}
