export type BackendWorkerStatus = "idle" | "busy" | "rest" | "offline";

export type BackendHazardStatus =
  | "reported"
  | "analyzing"
  | "dispatched"
  | "in_progress"
  | "pending_review"
  | "closed"
  | "rejected";

export type BackendRiskLevel = "critical" | "high" | "medium" | "low";

export type BackendKnowledgeCategory = "regulation" | "history_case" | "sop" | "incident_review";

export type BackendWorkOrderStatus =
  | "pending_accept"
  | "in_progress"
  | "pending_review"
  | "closed"
  | "reopened"
  | "cancelled";

export type BackendWorkOrderActionType = "cleared" | "reinforced" | "isolated" | "monitoring" | "other";

export interface BackendWorkerResponse {
  id: string;
  employee_code: string;
  name: string;
  team_name: string | null;
  role_label: string | null;
  specialty: string | null;
  status: BackendWorkerStatus;
  latitude: number | null;
  longitude: number | null;
  profile: Record<string, unknown>;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
}

export interface BackendTowerResponse {
  id: string;
  line_id: string;
  tower_code: string;
  tower_name: string | null;
  voltage_level: number;
  jurisdiction: string | null;
  latitude: number | null;
  longitude: number | null;
  properties: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface BackendHazardResponse {
  id: string;
  tower_id: string | null;
  reported_by_worker_id: string | null;
  source: string;
  status: BackendHazardStatus;
  title: string | null;
  description: string | null;
  hazard_type: string;
  risk_level: BackendRiskLevel | null;
  confidence_score: number | null;
  latitude: number | null;
  longitude: number | null;
  primary_image_url: string | null;
  edge_raw_result: Record<string, unknown>;
  weather_context: Record<string, unknown>;
  fusion_context: Record<string, unknown>;
  captured_at: string;
  created_at: string;
  updated_at: string;
}

export interface BackendHazardUploadResponse {
  status: string;
  message: string;
  hazard_id: string;
  image_url: string;
}

export interface BackendWorkOrderResponse {
  id: string;
  work_order_code: string | null;
  hazard_id: string;
  assigned_worker_id: string | null;
  title: string | null;
  summary: string;
  status: BackendWorkOrderStatus;
  final_risk_level: BackendRiskLevel;
  location_text: string | null;
  agent_reasoning: Record<string, unknown>;
  dispatch_context: Record<string, unknown>;
  dispatched_at: string | null;
  accepted_at: string | null;
  started_at: string | null;
  due_at: string | null;
  finished_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackendWorkOrderFeedbackResponse {
  id: string;
  work_order_id: string;
  submitted_by_worker_id: string | null;
  action_type: BackendWorkOrderActionType;
  remark: string | null;
  assistance_requested: boolean;
  review_status: string;
  review_comment: string | null;
  structured_payload: Record<string, unknown>;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackendKnowledgeResponse {
  id: string;
  category: BackendKnowledgeCategory;
  title: string | null;
  content_chunk: string;
  metadata: Record<string, unknown>;
  source_uri: string | null;
  source_version: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BackendDeleteResponse {
  status: string;
  id: string;
}
