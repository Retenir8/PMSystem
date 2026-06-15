export type BackendRiskLevel = 'critical' | 'high' | 'medium' | 'low'
export type BackendWorkerStatus = 'idle' | 'busy' | 'rest' | 'offline'
export type BackendHazardStatus =
  | 'reported'
  | 'analyzing'
  | 'dispatched'
  | 'in_progress'
  | 'pending_review'
  | 'closed'
  | 'rejected'
export type BackendWorkOrderStatus =
  | 'pending_accept'
  | 'in_progress'
  | 'pending_review'
  | 'closed'
  | 'reopened'
  | 'cancelled'

export interface BackendLine {
  id: string
  line_code: string
  line_name: string
  voltage_level: number
  region: string | null
  jurisdiction: string | null
  properties: Record<string, unknown>
  created_at: string
  updated_at: string
}

export interface BackendTower {
  id: string
  line_id: string
  tower_code: string
  tower_name: string | null
  voltage_level: number
  jurisdiction: string | null
  latitude: number | null
  longitude: number | null
  properties: Record<string, unknown>
  created_at: string
  updated_at: string
}

export interface BackendHazard {
  id: string
  tower_id: string | null
  reported_by_worker_id: string | null
  source: string
  status: BackendHazardStatus
  title: string | null
  description: string | null
  hazard_type: string
  risk_level: BackendRiskLevel | null
  confidence_score: number | null
  latitude: number | null
  longitude: number | null
  primary_image_url: string | null
  edge_raw_result: Record<string, unknown>
  weather_context: Record<string, unknown>
  fusion_context: Record<string, unknown>
  captured_at: string
  created_at: string
  updated_at: string
}

export interface BackendWorker {
  id: string
  employee_code: string
  name: string
  team_name: string | null
  role_label: string | null
  specialty: string | null
  status: BackendWorkerStatus
  latitude: number | null
  longitude: number | null
  profile: Record<string, unknown>
  last_seen_at: string
  created_at: string
  updated_at: string
}

export interface BackendWorkOrder {
  id: string
  work_order_code: string | null
  hazard_id: string
  assigned_worker_id: string | null
  title: string | null
  summary: string
  status: BackendWorkOrderStatus
  final_risk_level: BackendRiskLevel
  location_text: string | null
  agent_reasoning: Record<string, unknown>
  dispatch_context: Record<string, unknown>
  dispatched_at: string | null
  accepted_at: string | null
  started_at: string | null
  due_at: string | null
  finished_at: string | null
  closed_at: string | null
  created_at: string
  updated_at: string
}

export interface BackendWorkOrderCreate {
  hazard_id: string
  assigned_worker_id: string | null
  title: string
  summary: string
  final_risk_level: BackendRiskLevel
  location_text: string | null
  agent_reasoning: Record<string, unknown>
  dispatch_context: Record<string, unknown>
}
