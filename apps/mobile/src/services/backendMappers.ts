import type {
  BackendHazardResponse,
  BackendKnowledgeResponse,
  BackendRiskLevel,
  BackendTowerResponse,
  BackendWorkOrderResponse,
  BackendWorkerResponse,
} from "@/types/backend";
import type {
  AgentSuggestion,
  DispatchTask,
  HazardLevel,
  NearbyTower,
  WorkerMetrics,
  WorkerProfile,
} from "@/types/domain";
import { apiClient } from "@/services/apiClient";
import { calculateDistanceKm } from "@/utils/geo";

const DEFAULT_ACTION_OPTIONS = ["cleared", "reinforced", "isolated", "monitoring", "other"] as const;
const LOCAL_ALERT_PLACEHOLDER_URLS = {
  bird: "/static/alert-placeholders/alert-bird-risk.jpg",
  equipment: "/static/alert-placeholders/alert-equipment.jpg",
  fire: "/static/alert-placeholders/alert-fire.jpg",
  foreignObject: "/static/alert-placeholders/alert-foreign-object.jpg",
  ice: "/static/alert-placeholders/alert-ice-covered.jpg",
} as const;

const toRecord = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return value as Record<string, unknown>;
};

const toString = (value: unknown, fallback = "") => (typeof value === "string" && value.trim().length > 0 ? value : fallback);

const toStringArray = (value: unknown) =>
  Array.isArray(value) ? value.map((item) => toString(item)).filter((item) => item.length > 0) : [];

const toNumber = (value: unknown, fallback = 0) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

const titleCase = (value: string) =>
  value
    .replace(/_/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");

const buildAvatarLabel = (name: string, profile: Record<string, unknown>) => {
  const configured = toString(profile.avatarLabel);
  if (configured) {
    return configured;
  }

  return name.slice(0, 2).toUpperCase() || "PM";
};

const createPlaceholderImage = (title: string, tone: HazardLevel) => {
  const accent = tone === "critical" ? "#B91C1C" : tone === "high" ? "#A95C00" : tone === "medium" ? "#087F6F" : "#5B7D75";
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="720" viewBox="0 0 1200 720" fill="none">
      <rect width="1200" height="720" rx="40" fill="#BADBD2"/>
      <rect x="38" y="38" width="1124" height="644" rx="30" fill="#E9F9F3" stroke="rgba(8,127,111,0.28)"/>
      <path d="M120 560L282 328L438 458L566 248L716 372L866 206L1060 404" stroke="${accent}" stroke-width="7" stroke-linecap="round"/>
      <circle cx="282" cy="328" r="14" fill="${accent}"/>
      <circle cx="866" cy="206" r="16" fill="${accent}"/>
      <text x="96" y="112" fill="#0F332F" font-family="Arial, sans-serif" font-size="34">${title}</text>
    </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const shouldPreferSeedDemoImage = (hazard: BackendHazardResponse | null) =>
  Boolean(hazard?.primary_image_url?.includes("/static/uploads/jinan/"));

const getSeedDemoImageUrl = (hazard: BackendHazardResponse | null) => {
  if (!hazard) {
    return "";
  }

  const keyword = [
    hazard.hazard_type,
    hazard.title,
    hazard.description,
    String(toRecord(hazard.edge_raw_result).hazard_type ?? ""),
    String(toRecord(hazard.edge_raw_result).label ?? ""),
  ]
    .filter((value) => typeof value === "string" && value.trim().length > 0)
    .join(" ")
    .toLowerCase();

  if (/bird|nest/.test(keyword)) {
    return LOCAL_ALERT_PLACEHOLDER_URLS.bird;
  }

  if (/foreign|object|tree|banner|film/.test(keyword)) {
    return LOCAL_ALERT_PLACEHOLDER_URLS.foreignObject;
  }

  if (/ice|icing/.test(keyword)) {
    return LOCAL_ALERT_PLACEHOLDER_URLS.ice;
  }

  if (/fire|smoke|fog/.test(keyword)) {
    return LOCAL_ALERT_PLACEHOLDER_URLS.fire;
  }

  if (/insulator|connector|hotspot|equipment|foundation|pollution|damper/.test(keyword)) {
    return LOCAL_ALERT_PLACEHOLDER_URLS.equipment;
  }

  return "";
};

const mapRiskLevel = (value: BackendRiskLevel | null | undefined): HazardLevel => {
  if (value === "critical" || value === "high" || value === "medium" || value === "low") {
    return value;
  }

  return "medium";
};

const mapWorkOrderStage = (value: BackendWorkOrderResponse["status"]): DispatchTask["status"] => {
  if (value === "closed" || value === "cancelled") {
    return "completed";
  }

  if (value === "reopened") {
    return "in_progress";
  }

  return value;
};

const buildWeatherHint = (weatherContext: Record<string, unknown>) => {
  const weatherDesc = toString(weatherContext.weather_desc);
  const windScale = weatherContext.wind_scale;
  const humidity = weatherContext.humidity;

  const parts = [
    weatherDesc,
    typeof windScale === "number" ? `${windScale}级风` : "",
    typeof humidity === "number" ? `湿度${humidity}%` : "",
  ].filter((item) => item.length > 0);

  return parts.join(" · ") || "等待中控同步气象上下文";
};

const buildAgentSuggestion = (
  agentReasoning: Record<string, unknown>,
  dispatchContext: Record<string, unknown>,
  fallbackSummary: string
): AgentSuggestion => {
  const summary =
    toString(agentReasoning.agent_b_advice) ||
    toString(agentReasoning.summary) ||
    toString(agentReasoning.agent_summary) ||
    fallbackSummary ||
    "请按现场标准流程进行复核与处置。";

  const riskReason =
    toString(agentReasoning.agent_a_risk_analysis) ||
    toString(agentReasoning.risk_reason) ||
    toString(dispatchContext.dispatch_reason) ||
    "当前任务由中控结合隐患信息和现场上下文生成。";

  const recommendedEquipment = toStringArray(agentReasoning.tools_required);
  const precautions =
    toStringArray(agentReasoning.precautions).length > 0
      ? toStringArray(agentReasoning.precautions)
      : [toString(dispatchContext.dispatch_reason, "现场作业前请再次确认周边环境和安全距离。")];

  return {
    summary,
    riskReason,
    recommendedEquipment:
      recommendedEquipment.length > 0 ? recommendedEquipment : ["绝缘杆", "移动终端", "现场补拍设备"],
    precautions,
  };
};

const buildTowerStatus = (distanceKm: number): NearbyTower["status"] => {
  if (distanceKm <= 1) {
    return "urgent";
  }

  if (distanceKm <= 2.5) {
    return "attention";
  }

  return "normal";
};

const buildCoordinates = (
  hazard: BackendHazardResponse | null,
  tower: BackendTowerResponse | null,
  fallback: { latitude: number; longitude: number } | null
) => {
  const latitude = tower?.latitude ?? hazard?.latitude ?? fallback?.latitude ?? 0;
  const longitude = tower?.longitude ?? hazard?.longitude ?? fallback?.longitude ?? 0;
  return {
    latitude,
    longitude,
  };
};

const buildHazardTag = (level: HazardLevel, hazard: BackendHazardResponse | null) => {
  const descriptor =
    toString(hazard?.title) ||
    titleCase(toString(hazard?.hazard_type, "现场隐患"));

  return `${level === "critical" ? "高危" : level === "high" ? "较高" : level === "medium" ? "中等" : "常规"}-${descriptor}`;
};

export const mapWorkerResponseToProfile = (
  worker: BackendWorkerResponse,
  metrics?: Partial<WorkerMetrics>
): WorkerProfile => {
  const profile = toRecord(worker.profile);
  const fallbackOnTimeRate = toNumber(profile.onTimeRate, 0);

  return {
    id: worker.id,
    name: worker.name,
    employeeId: worker.employee_code,
    teamName: toString(worker.team_name, "待同步班组"),
    shiftLabel: toString(profile.shiftLabel, "待同步班次"),
    status: worker.status,
    avatarLabel: buildAvatarLabel(worker.name, profile),
    roleLabel: toString(worker.role_label, "现场作业人员"),
    metrics: {
      mitigatedCountMonth: metrics?.mitigatedCountMonth ?? 0,
      onTimeRate: metrics?.onTimeRate ?? fallbackOnTimeRate,
      completedToday: metrics?.completedToday ?? 0,
      criticalPending: metrics?.criticalPending ?? 0,
    },
    specialty: toString(worker.specialty),
    latitude: worker.latitude,
    longitude: worker.longitude,
    lastSeenAt: worker.last_seen_at,
  };
};

export const mapTowerResponseToNearbyTower = (
  tower: BackendTowerResponse,
  origin: { latitude: number; longitude: number } | null
): NearbyTower => {
  const coordinates = {
    latitude: tower.latitude ?? 0,
    longitude: tower.longitude ?? 0,
  };
  const distanceKm = tower.latitude !== null && tower.longitude !== null ? calculateDistanceKm(origin, coordinates) : 0;

  return {
    id: tower.id,
    code: tower.tower_code,
    name: toString(tower.tower_name, tower.tower_code),
    jurisdiction: toString(tower.jurisdiction, "待同步辖区"),
    distanceKm,
    status: buildTowerStatus(distanceKm),
    coordinates,
  };
};

export const mapKnowledgeResponseToResult = (entry: BackendKnowledgeResponse) => {
  const metadata = toRecord(entry.metadata);
  const tags = Object.values(metadata)
    .filter((value) => typeof value === "string" || typeof value === "number")
    .map((value) => String(value))
    .slice(0, 4);

  return {
    id: entry.id,
    title: toString(entry.title, "知识条目"),
    summary: entry.content_chunk,
    tags: tags.length > 0 ? tags : [entry.category],
    updatedAt: entry.updated_at,
    category: entry.category,
    sourceUri: entry.source_uri ?? undefined,
  };
};

export const mapWorkOrderBundleToTask = ({
  workOrder,
  hazard,
  tower,
  origin,
  localAfterImages = [],
}: {
  workOrder: BackendWorkOrderResponse;
  hazard: BackendHazardResponse | null;
  tower: BackendTowerResponse | null;
  origin: { latitude: number; longitude: number } | null;
  localAfterImages?: string[];
}): DispatchTask => {
  const level = mapRiskLevel(hazard?.risk_level ?? workOrder.final_risk_level);
  const coordinates = buildCoordinates(hazard, tower, origin);
  const distanceKm =
    Number.isFinite(coordinates.latitude) && Number.isFinite(coordinates.longitude)
      ? calculateDistanceKm(origin, coordinates)
      : 0;
  const dueAt = workOrder.due_at ?? workOrder.dispatched_at ?? workOrder.created_at;
  const countdownSeconds = workOrder.due_at
    ? Math.max(0, Math.round((new Date(workOrder.due_at).getTime() - Date.now()) / 1000))
    : 0;

  const backendBeforeImage = apiClient.resolveAssetUrl(hazard?.primary_image_url);
  const seedDemoImage = shouldPreferSeedDemoImage(hazard) ? getSeedDemoImageUrl(hazard) : "";
  const beforeImage = seedDemoImage || backendBeforeImage || createPlaceholderImage(workOrder.summary, level);
  const structuredPayload = toRecord(workOrder.dispatch_context);
  const agentReasoning = toRecord(workOrder.agent_reasoning);

  return {
    id: workOrder.id,
    hazardId: workOrder.hazard_id,
    towerId: tower?.id ?? hazard?.tower_id ?? null,
    backendStatus: workOrder.status,
    towerCode: toString(tower?.tower_code, "待匹配塔台"),
    towerName: toString(tower?.tower_name, toString(workOrder.location_text, "现场位置待同步")),
    hazardTag: buildHazardTag(level, hazard),
    title: toString(workOrder.title, toString(hazard?.title, "现场处置任务")),
    summary: toString(workOrder.summary, toString(hazard?.description, "等待中控补充任务说明")),
    level,
    status: mapWorkOrderStage(workOrder.status),
    distanceKm,
    expectedFinishAt: dueAt,
    issuedAt: workOrder.dispatched_at ?? workOrder.created_at,
    countdownSeconds,
    coordinates,
    locationText: toString(workOrder.location_text, toString(tower?.tower_name, "现场位置待同步")),
    weatherHint: buildWeatherHint(toRecord(hazard?.weather_context)),
    beforeImages: [beforeImage],
    afterImages: localAfterImages,
    guidance:
      toString(structuredPayload.dispatch_reason) ||
      toString(workOrder.location_text) ||
      "请按标准作业流程完成现场核查和闭环反馈。",
    actionOptions: [...DEFAULT_ACTION_OPTIONS],
    agentSuggestion: buildAgentSuggestion(agentReasoning, structuredPayload, workOrder.summary),
    updatedAt: workOrder.updated_at,
  };
};
