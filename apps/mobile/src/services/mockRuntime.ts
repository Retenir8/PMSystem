import {
  emptyHazardDraft,
  initialLocation,
  initialNearbyTowers,
  initialTasks,
  initialWarnings,
  initialWorker,
  knowledgeBase,
} from "@/mocks/data";
import type {
  ActionFeedback,
  DashboardSnapshot,
  DispatchTask,
  HazardDraft,
  KnowledgeSearchResponse,
  SocketEvent,
  TaskStage,
  UploadAsset,
  UploadKind,
  WarningBrief,
  WorkerProfile,
  WorkerStatus,
} from "@/types/domain";

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const wait = (ms = 260) => new Promise((resolve) => setTimeout(resolve, ms));

const levelWeight = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
} as const;

const stageOrder: Record<TaskStage, number> = {
  pending_accept: 0,
  in_progress: 1,
  pending_review: 2,
  completed: 3,
};

const state = {
  worker: clone(initialWorker),
  tasks: clone(initialTasks),
  warnings: clone(initialWarnings),
  nearbyTowers: clone(initialNearbyTowers),
  location: clone(initialLocation),
  recentQueries: ["覆冰异物处理", "鸟巢隐患判断", "绝缘子裂纹复核"],
};

const buildWarnings = (): WarningBrief[] =>
  clone(
    state.tasks
      .filter((task) => task.status !== "completed")
      .sort((left, right) => levelWeight[right.level] - levelWeight[left.level])
      .slice(0, 3)
      .map((task) => ({
        id: `warn-${task.id}`,
        title: `${task.towerCode} ${task.title}`,
        description: task.summary,
        level: task.level,
        issuedAt: task.issuedAt,
      }))
  );

const findUrgentTask = (): DispatchTask | null => {
  const candidate = state.tasks
    .filter((task) => task.status !== "completed")
    .sort((left, right) => {
      const levelDelta = levelWeight[right.level] - levelWeight[left.level];
      if (levelDelta !== 0) {
        return levelDelta;
      }

      return left.countdownSeconds - right.countdownSeconds;
    })[0];

  return candidate ? clone(candidate) : null;
};

const sortTasks = (tasks: DispatchTask[]) =>
  tasks.sort((left, right) => {
    if (stageOrder[left.status] !== stageOrder[right.status]) {
      return stageOrder[left.status] - stageOrder[right.status];
    }

    const levelDelta = levelWeight[right.level] - levelWeight[left.level];
    if (levelDelta !== 0) {
      return levelDelta;
    }

    return left.distanceKm - right.distanceKm;
  });

const createDashboardSnapshot = (): DashboardSnapshot => ({
  worker: clone(state.worker),
  urgentTask: findUrgentTask(),
  warnings: buildWarnings(),
});

export const mockRuntime = {
  async getDashboardSnapshot(): Promise<DashboardSnapshot> {
    await wait();
    return createDashboardSnapshot();
  },

  async getWorkerProfile(): Promise<WorkerProfile> {
    await wait(180);
    return clone(state.worker);
  },

  async updateWorkerStatus(status: WorkerStatus): Promise<WorkerProfile> {
    await wait(180);
    state.worker.status = status;
    state.worker.lastSeenAt = new Date().toISOString();
    return clone(state.worker);
  },

  async listTasks(): Promise<DispatchTask[]> {
    await wait();
    return clone(sortTasks([...state.tasks]));
  },

  async getTaskById(taskId: string): Promise<DispatchTask | null> {
    await wait(180);
    const task = state.tasks.find((item) => item.id === taskId);
    return task ? clone(task) : null;
  },

  async submitActionFeedback(payload: ActionFeedback): Promise<DispatchTask> {
    await wait(420);
    const index = state.tasks.findIndex((item) => item.id === payload.taskId);
    if (index === -1) {
      throw new Error("工单不存在，无法提交闭环。");
    }

    const current = state.tasks[index];
    current.status = "pending_review";
    current.backendStatus = "pending_review";
    current.afterImages = payload.afterImages.map((item) => item.url);
    current.countdownSeconds = 0;
    current.guidance = payload.assistanceRequested
      ? "已发起协助请求，请等待中控回传支援安排。"
      : "闭环资料已提交，等待中控审核。";
    current.updatedAt = new Date().toISOString();

    return clone(current);
  },

  async submitHazardReport(draft: HazardDraft): Promise<{ reportId: string; taskId: string }> {
    await wait(520);
    const reportId = `report-${Date.now()}`;
    const taskId = `task-report-${Date.now()}`;
    const matchedTower = draft.matchedTower ?? state.nearbyTowers[0];
    const createdTask: DispatchTask = {
      id: taskId,
      hazardId: reportId,
      towerId: matchedTower.id,
      backendStatus: "pending_accept",
      towerCode: matchedTower.code,
      towerName: matchedTower.name,
      hazardTag: "新增-待研判",
      title: "现场上报隐患待受理",
      summary: draft.description || "现场新上报隐患，等待智能体研判与中控派单。",
      level: "high",
      status: "pending_accept",
      distanceKm: matchedTower.distanceKm,
      expectedFinishAt: new Date(Date.now() + 90 * 60_000).toISOString(),
      issuedAt: new Date().toISOString(),
      countdownSeconds: 90 * 60,
      coordinates: clone(matchedTower.coordinates),
      locationText: draft.location?.address ?? state.location.address,
      weatherHint: "等待中控分析与派单",
      beforeImages: draft.images.length > 0 ? draft.images.map((item) => item.url) : state.tasks[0].beforeImages,
      afterImages: [],
      guidance: "该上报记录已进入预分析队列，稍后会在中控大屏触发告警并生成工单。",
      actionOptions: ["monitoring", "isolated", "cleared"],
      agentSuggestion: {
        summary: "建议先保持安全距离，等待中控结合天气与台账完成进一步研判。",
        riskReason: "主动上报隐患尚未完成复核，优先确保资料完整和位置准确。",
        recommendedEquipment: ["移动终端", "补拍全景图", "语音备注"],
        precautions: ["尽量补充方位照片", "描述异物大小与摆幅", "若位置危险先设置现场警示"],
      },
      updatedAt: new Date().toISOString(),
    };

    state.tasks.unshift(createdTask);
    return { reportId, taskId };
  },

  async getCurrentLocation() {
    await wait(220);
    state.location.updatedAt = new Date().toISOString();
    return clone(state.location);
  },

  async getNearbyTowers() {
    await wait(240);
    return clone([...state.nearbyTowers].sort((left, right) => left.distanceKm - right.distanceKm));
  },

  async getNearestTower() {
    await wait(160);
    return clone([...state.nearbyTowers].sort((left, right) => left.distanceKm - right.distanceKm)[0] ?? null);
  },

  async searchKnowledge(query: string): Promise<KnowledgeSearchResponse> {
    await wait(320);
    const normalized = query.trim().toLowerCase();
    const references = knowledgeBase.filter((item) => {
      if (!normalized) {
        return true;
      }

      return [item.title, item.summary, item.tags.join(" ")].join(" ").toLowerCase().includes(normalized);
    });

    const answer =
      normalized.length === 0
        ? "输入设备、隐患或处置动作关键词后，智能助手会结合标准手册返回现场可执行建议。"
        : `智能助手已结合“${query}”检索相似案例，建议优先查看标准 SOP、风险原因和补拍要求，再决定是否请求支援。`;

    if (normalized.length > 0) {
      state.recentQueries = [query, ...state.recentQueries.filter((item) => item !== query)].slice(0, 5);
    }

    return {
      query,
      answer,
      references: clone(references.slice(0, 4)),
      recentQueries: clone(state.recentQueries),
    };
  },

  async registerUploadedAssets(localPaths: string[], kind: UploadKind): Promise<UploadAsset[]> {
    await wait(220);
    return localPaths.map((path, index) => ({
      id: `${kind}-${Date.now()}-${index}`,
      name: `${kind}-${index + 1}.jpg`,
      url: path,
      localPath: path,
      kind,
      status: "uploaded",
      uploadedAt: new Date().toISOString(),
    }));
  },

  createEmptyDraft() {
    return emptyHazardDraft();
  },

  peekUrgentTask() {
    return findUrgentTask();
  },

  peekWorker() {
    return clone(state.worker);
  },

  createTaskUpdateEvent(task: DispatchTask): SocketEvent<{ task: DispatchTask }> {
    return {
      type: "task-updated",
      at: new Date().toISOString(),
      payload: {
        task: clone(task),
      },
    };
  },
};
