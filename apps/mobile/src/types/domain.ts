export type WorkerStatus = "idle" | "busy" | "rest" | "offline";

export type HazardLevel = "critical" | "high" | "medium" | "low";

export type TaskStage = "pending_accept" | "in_progress" | "pending_review" | "completed";

export type UploadKind = "hazard" | "before" | "after" | "annotation";

export type UploadStatus = "queued" | "uploaded" | "failed";

export type ActionType = "cleared" | "reinforced" | "isolated" | "monitoring" | "other";

export type SocketEventType =
  | "connection-changed"
  | "worker-status-changed"
  | "urgent-task-assigned"
  | "task-updated";

export type EdgeInferenceStatus = "idle" | "warming" | "ready" | "running" | "succeeded" | "failed" | "unsupported";

export interface WorkerMetrics {
  mitigatedCountMonth: number;
  onTimeRate: number;
  completedToday: number;
  criticalPending: number;
}

export interface WorkerProfile {
  id: string;
  name: string;
  employeeId: string;
  teamName: string;
  shiftLabel: string;
  status: WorkerStatus;
  avatarLabel: string;
  roleLabel: string;
  metrics: WorkerMetrics;
  specialty?: string;
  latitude: number | null;
  longitude: number | null;
  lastSeenAt: string;
}

export interface AgentSuggestion {
  summary: string;
  riskReason: string;
  recommendedEquipment: string[];
  precautions: string[];
}

export interface DispatchTask {
  id: string;
  hazardId: string | null;
  towerId: string | null;
  backendStatus: string;
  towerCode: string;
  towerName: string;
  hazardTag: string;
  title: string;
  summary: string;
  level: HazardLevel;
  status: TaskStage;
  distanceKm: number;
  expectedFinishAt: string;
  issuedAt: string;
  countdownSeconds: number;
  coordinates: {
    latitude: number;
    longitude: number;
  };
  locationText: string;
  weatherHint: string;
  beforeImages: string[];
  afterImages: string[];
  guidance: string;
  actionOptions: ActionType[];
  agentSuggestion: AgentSuggestion;
  updatedAt: string;
}

export interface WarningBrief {
  id: string;
  title: string;
  description: string;
  level: HazardLevel;
  issuedAt: string;
}

export interface LocationSnapshot {
  latitude: number;
  longitude: number;
  address: string;
  nearestTowerCode: string;
  accuracyText: string;
  updatedAt: string;
}

export interface NearbyTower {
  id: string;
  code: string;
  name: string;
  jurisdiction: string;
  distanceKm: number;
  status: "normal" | "attention" | "urgent";
  coordinates: {
    latitude: number;
    longitude: number;
  };
}

export interface UploadAsset {
  id: string;
  name: string;
  url: string;
  localPath?: string;
  kind: UploadKind;
  status: UploadStatus;
  uploadedAt: string;
}

export interface EdgeInferenceCapability {
  supported: boolean;
  status: EdgeInferenceStatus;
  platform: string;
  runtime: string;
  modelFormat: string;
  supportsSingleImage: boolean;
  supportsRealtime: boolean;
  message: string;
}

export interface EdgeInferencePrediction {
  classIndex: number;
  labelId: string;
  labelDisplay: string;
  score: number;
  rawScore: number;
}

export interface EdgeInferenceResult {
  supported: boolean;
  status: EdgeInferenceStatus;
  platform: string;
  runtime: string;
  modelId: string;
  modelFormat: string;
  imageAssetId: string | null;
  title: string;
  latencyMs: number;
  topPrediction: EdgeInferencePrediction | null;
  predictions: EdgeInferencePrediction[];
  inputWidth: number;
  inputHeight: number;
  analyzedAt: string;
  message: string;
  error?: string;
}

export interface HazardDraft {
  images: UploadAsset[];
  annotationNotes: string;
  location: LocationSnapshot | null;
  matchedTower: NearbyTower | null;
  description: string;
  voiceNotePending: boolean;
  voicePlaceholderText: string;
  edgeInference: EdgeInferenceResult | null;
}

export interface ActionFeedback {
  taskId: string;
  actionType: ActionType;
  beforeImages: UploadAsset[];
  afterImages: UploadAsset[];
  remark: string;
  assistanceRequested: boolean;
}

export interface KnowledgeResult {
  id: string;
  title: string;
  summary: string;
  tags: string[];
  updatedAt: string;
  category?: string;
  sourceUri?: string;
}

export interface KnowledgeSearchResponse {
  query: string;
  answer: string;
  references: KnowledgeResult[];
  recentQueries: string[];
}

export interface DashboardSnapshot {
  worker: WorkerProfile;
  urgentTask: DispatchTask | null;
  warnings: WarningBrief[];
}

export interface HazardReportSubmission {
  hazardId: string;
  imageUrl: string;
  message: string;
}

export interface SocketEvent<T = Record<string, unknown>> {
  type: SocketEventType;
  at: string;
  payload: T;
}
