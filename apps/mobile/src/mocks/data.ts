import type {
  DispatchTask,
  HazardDraft,
  KnowledgeResult,
  LocationSnapshot,
  NearbyTower,
  WarningBrief,
  WorkerProfile,
} from "@/types/domain";

const createSvgPlaceholder = (title: string, subtitle: string, accent: "green" | "red" | "gold") => {
  const accentColor = accent === "green" ? "#087F6F" : accent === "gold" ? "#A95C00" : "#B91C1C";
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="720" viewBox="0 0 1200 720" fill="none">
      <rect width="1200" height="720" rx="40" fill="#BADBD2"/>
      <rect x="34" y="34" width="1132" height="652" rx="30" fill="url(#paint0_linear)" stroke="rgba(8,127,111,0.28)"/>
      <path d="M120 560L270 320L410 448L520 252L680 360L810 210L1088 406" stroke="${accentColor}" stroke-width="6" stroke-linecap="round"/>
      <circle cx="270" cy="320" r="14" fill="${accentColor}"/>
      <circle cx="810" cy="210" r="16" fill="${accentColor}"/>
      <rect x="86" y="84" width="242" height="52" rx="26" fill="${accentColor}" fill-opacity="0.16" stroke="${accentColor}" />
      <text x="110" y="118" fill="#0F332F" font-family="Arial, sans-serif" font-size="26">${title}</text>
      <text x="90" y="614" fill="#0F332F" font-family="Arial, sans-serif" font-size="54" font-weight="700">${subtitle}</text>
      <defs>
        <linearGradient id="paint0_linear" x1="600" y1="34" x2="600" y2="686" gradientUnits="userSpaceOnUse">
          <stop stop-color="#F8FFFC"/>
          <stop offset="1" stop-color="#DFF3EC"/>
        </linearGradient>
      </defs>
    </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const now = Date.now();

const minutesFromNow = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

export const initialWorker: WorkerProfile = {
  id: "worker-001",
  name: "刘志强",
  employeeId: "PM-W-24017",
  teamName: "南岭巡检一班",
  shiftLabel: "白班 08:00 - 20:00",
  status: "idle",
  avatarLabel: "LZ",
  roleLabel: "线路巡视工",
  metrics: {
    mitigatedCountMonth: 28,
    onTimeRate: 0.94,
    completedToday: 6,
    criticalPending: 2,
  },
  specialty: "异物清障 / 鸟巢处理",
  latitude: 23.1492,
  longitude: 113.3623,
  lastSeenAt: minutesAgo(2),
};

export const initialLocation: LocationSnapshot = {
  latitude: 23.1492,
  longitude: 113.3623,
  address: "广东省广州市黄埔区长岭街道南岭一线巡检通道",
  nearestTowerCode: "TL-08-1309",
  accuracyText: "GPS ±8m",
  updatedAt: minutesAgo(2),
};

export const initialNearbyTowers: NearbyTower[] = [
  {
    id: "tower-1309",
    code: "TL-08-1309",
    name: "南岭一线 1309 塔",
    jurisdiction: "南岭巡检片区 A",
    distanceKm: 0.4,
    status: "urgent",
    coordinates: { latitude: 23.1499, longitude: 113.3618 },
  },
  {
    id: "tower-1310",
    code: "TL-08-1310",
    name: "南岭一线 1310 塔",
    jurisdiction: "南岭巡检片区 A",
    distanceKm: 0.8,
    status: "attention",
    coordinates: { latitude: 23.1514, longitude: 113.3661 },
  },
  {
    id: "tower-1278",
    code: "TL-08-1278",
    name: "长岭支线 1278 塔",
    jurisdiction: "长岭支线 B",
    distanceKm: 1.7,
    status: "normal",
    coordinates: { latitude: 23.1434, longitude: 113.3579 },
  },
];

export const initialTasks: DispatchTask[] = [
  {
    id: "task-urgent-1309",
    hazardId: "hazard-1309",
    towerId: "tower-1309",
    backendStatus: "in_progress",
    towerCode: "TL-08-1309",
    towerName: "南岭一线 1309 塔",
    hazardTag: "高危-覆冰异物",
    title: "覆冰异物悬挂处置",
    summary: "导线异物摆幅异常，需要立即携带绝缘杆清除并回传闭环照片。",
    level: "critical",
    status: "in_progress",
    distanceKm: 0.9,
    expectedFinishAt: minutesFromNow(42),
    issuedAt: minutesAgo(12),
    countdownSeconds: 42 * 60,
    coordinates: { latitude: 23.1499, longitude: 113.3618 },
    locationText: "南岭一线 / 1309 塔 / 北侧坡道通道",
    weatherHint: "大风黄色预警，阵风 7 级",
    beforeImages: [createSvgPlaceholder("Critical Hazard", "Tower 1309", "red")],
    afterImages: [],
    guidance: "沿巡检通道北侧上行，近塔位风偏明显，作业前先确认绝缘间距和防风站位。",
    actionOptions: ["cleared", "reinforced", "isolated"],
    agentSuggestion: {
      summary: "当前为大风天气，异物悬挂风险极高，建议优先使用长绝缘杆清除并由同伴辅助监护。",
      riskReason: "异物存在摆幅扩大可能，容易引发短时闪络或导线受损。",
      recommendedEquipment: ["长绝缘杆", "防风牵引绳", "绝缘手套", "头灯"],
      precautions: ["先确认落点区域无人", "风偏增大时保持双人协作", "作业后补拍导线近景"],
    },
    updatedAt: minutesAgo(5),
  },
  {
    id: "task-pending-1310",
    hazardId: "hazard-1310",
    towerId: "tower-1310",
    backendStatus: "pending_accept",
    towerCode: "TL-08-1310",
    towerName: "南岭一线 1310 塔",
    hazardTag: "较高-鸟巢隐患",
    title: "鸟巢异物清理",
    summary: "塔窗侧发现大型鸟巢，强风下可能坠落至相线附近。",
    level: "high",
    status: "pending_accept",
    distanceKm: 1.3,
    expectedFinishAt: minutesFromNow(96),
    issuedAt: minutesAgo(18),
    countdownSeconds: 96 * 60,
    coordinates: { latitude: 23.1514, longitude: 113.3661 },
    locationText: "南岭一线 / 1310 塔 / 西侧塔窗",
    weatherHint: "风速偏大，建议双人作业",
    beforeImages: [createSvgPlaceholder("Bird Nest Hazard", "Tower 1310", "gold")],
    afterImages: [],
    guidance: "优先检查塔窗和横担连接处，确认是否需要先加固再移除。",
    actionOptions: ["cleared", "reinforced", "monitoring"],
    agentSuggestion: {
      summary: "建议先补拍全景，再拆除鸟巢并记录散落物处理情况。",
      riskReason: "鸟巢受风后可能接触导线，形成短路或掉落风险。",
      recommendedEquipment: ["安全绳", "封存袋", "长柄夹具"],
      precautions: ["拆除前拍摄全景证据", "清除后复核塔窗连接点", "必要时上报生态协同记录"],
    },
    updatedAt: minutesAgo(12),
  },
  {
    id: "task-review-1266",
    hazardId: "hazard-1266",
    towerId: "tower-1266",
    backendStatus: "pending_review",
    towerCode: "TL-08-1266",
    towerName: "跨江重点区段 1266 塔",
    hazardTag: "较高-金具松动",
    title: "金具加固闭环待审",
    summary: "现场已完成加固，等待中控审核处置结果。",
    level: "high",
    status: "pending_review",
    distanceKm: 4.3,
    expectedFinishAt: minutesAgo(30),
    issuedAt: minutesAgo(180),
    countdownSeconds: 0,
    coordinates: { latitude: 23.1663, longitude: 113.3751 },
    locationText: "跨江重点区段 / 1266 塔 / 横担连接处",
    weatherHint: "审核中，等待确认",
    beforeImages: [createSvgPlaceholder("Hardware Loose", "Tower 1266", "red")],
    afterImages: [createSvgPlaceholder("Reinforced", "Tower 1266", "green")],
    guidance: "保持通讯畅通，等待调度审核。",
    actionOptions: ["reinforced", "isolated"],
    agentSuggestion: {
      summary: "当前资料已满足闭环审核要求，审核通过后可自动归档。",
      riskReason: "金具类隐患需要确保处理后照片包含构件编号和整体环境。",
      recommendedEquipment: ["补光灯", "记录笔"],
      precautions: ["保留原始照片", "若审核退回需补拍连接细节"],
    },
    updatedAt: minutesAgo(25),
  },
  {
    id: "task-done-1211",
    hazardId: "hazard-1211",
    towerId: "tower-1211",
    backendStatus: "closed",
    towerCode: "TL-08-1211",
    towerName: "南岭一线 1211 塔",
    hazardTag: "常规-防鸟刺复位",
    title: "防鸟刺复位完成",
    summary: "现场已完成复位并通过审核。",
    level: "low",
    status: "completed",
    distanceKm: 6.4,
    expectedFinishAt: minutesAgo(320),
    issuedAt: minutesAgo(560),
    countdownSeconds: 0,
    coordinates: { latitude: 23.1368, longitude: 113.3481 },
    locationText: "南岭一线 / 1211 塔 / 顶部横担",
    weatherHint: "已归档",
    beforeImages: [createSvgPlaceholder("Before", "Tower 1211", "gold")],
    afterImages: [createSvgPlaceholder("Completed", "Tower 1211", "green")],
    guidance: "无后续动作。",
    actionOptions: ["cleared"],
    agentSuggestion: {
      summary: "任务已关闭，建议一周内关注复发情况。",
      riskReason: "常规类隐患存在复发概率，但当前风险较低。",
      recommendedEquipment: ["巡检记录终端"],
      precautions: ["如复发可直接复用既有工单模板"],
    },
    updatedAt: minutesAgo(300),
  },
];

export const initialWarnings: WarningBrief[] = [
  {
    id: "warn-1309",
    title: "1309 塔高危异物正在处置",
    description: "大风天气下摆幅增大，已触发优先调度。",
    level: "critical",
    issuedAt: minutesAgo(8),
  },
  {
    id: "warn-1310",
    title: "1310 塔鸟巢隐患待接单",
    description: "现场距离 1.3km，可安排就近工人接单。",
    level: "high",
    issuedAt: minutesAgo(16),
  },
];

export const knowledgeBase: KnowledgeResult[] = [
  {
    id: "kb-1",
    title: "覆冰异物现场清除 SOP",
    summary: "适用于大风和覆冰条件下的导线异物清除，强调绝缘杆使用顺序和站位要求。",
    tags: ["覆冰", "异物", "高危"],
    updatedAt: minutesAgo(1440),
  },
  {
    id: "kb-2",
    title: "鸟巢隐患处置与环保协同说明",
    summary: "说明塔窗、横担和绝缘串周边鸟巢隐患的判断、拆除与记录要求。",
    tags: ["鸟巢", "生态", "巡检"],
    updatedAt: minutesAgo(2880),
  },
  {
    id: "kb-3",
    title: "绝缘子裂纹拍摄与复核指南",
    summary: "给出补拍角度、裂纹判别和需要回传的关键照片类型。",
    tags: ["绝缘子", "裂纹", "复核"],
    updatedAt: minutesAgo(5600),
  },
];

export const emptyHazardDraft = (): HazardDraft => ({
  images: [],
  annotationNotes: "",
  location: null,
  matchedTower: null,
  description: "",
  voiceNotePending: true,
  voicePlaceholderText: "语音速记将在后续联调中接入，当前可先填写现场大白话描述。",
  edgeInference: null,
});
