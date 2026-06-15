import { appConfig } from "@/config/env";
import { apiClient } from "@/services/apiClient";
import { mapWorkOrderBundleToTask } from "@/services/backendMappers";
import { buildDashboardSnapshot } from "@/services/dashboardAggregator";
import { mockRuntime } from "@/services/mockRuntime";
import { workerService } from "@/services/workerService";
import type {
  BackendHazardResponse,
  BackendWorkOrderFeedbackResponse,
  BackendWorkOrderResponse,
  BackendTowerResponse,
} from "@/types/backend";
import type { ActionFeedback, DispatchTask } from "@/types/domain";

const levelWeight = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
} as const;

const stageOrder = {
  pending_accept: 0,
  in_progress: 1,
  pending_review: 2,
  completed: 3,
} as const;

const hazardCache = new Map<string, BackendHazardResponse>();
const towerCache = new Map<string, BackendTowerResponse>();
const taskCache = new Map<string, DispatchTask>();
const sessionAfterImages = new Map<string, string[]>();

const sortTasks = (tasks: DispatchTask[]) =>
  [...tasks].sort((left, right) => {
    if (stageOrder[left.status] !== stageOrder[right.status]) {
      return stageOrder[left.status] - stageOrder[right.status];
    }

    const levelDelta = levelWeight[right.level] - levelWeight[left.level];
    if (levelDelta !== 0) {
      return levelDelta;
    }

    return left.distanceKm - right.distanceKm;
  });

const getWorkerCoordinates = async () => {
  const worker = await workerService.getCurrentWorkerProfile();
  if (worker.latitude === null || worker.longitude === null) {
    return null;
  }

  return {
    latitude: worker.latitude,
    longitude: worker.longitude,
  };
};

const getHazardById = async (hazardId: string) => {
  const cached = hazardCache.get(hazardId);
  if (cached) {
    return cached;
  }

  const hazard = await apiClient.request<BackendHazardResponse>({
    path: `/hazards/${hazardId}`,
  });
  hazardCache.set(hazardId, hazard);
  return hazard;
};

const getTowerById = async (towerId: string) => {
  const cached = towerCache.get(towerId);
  if (cached) {
    return cached;
  }

  const tower = await apiClient.request<BackendTowerResponse>({
    path: `/towers/${towerId}`,
  });
  towerCache.set(towerId, tower);
  return tower;
};

const getWorkOrderById = (taskId: string) =>
  apiClient.request<BackendWorkOrderResponse>({
    path: `/work-orders/${taskId}`,
  });

const hydrateTask = async (workOrder: BackendWorkOrderResponse) => {
  const hazard = workOrder.hazard_id ? await getHazardById(workOrder.hazard_id) : null;
  const tower = hazard?.tower_id ? await getTowerById(hazard.tower_id) : null;
  const origin = await getWorkerCoordinates();
  const task = mapWorkOrderBundleToTask({
    workOrder,
    hazard,
    tower,
    origin,
    localAfterImages: sessionAfterImages.get(workOrder.id) ?? [],
  });

  taskCache.set(task.id, task);
  return task;
};

export const taskService = {
  async getDashboardSnapshot() {
    if (appConfig.MOCK_ENABLED) {
      return mockRuntime.getDashboardSnapshot();
    }

    const [worker, tasks] = await Promise.all([workerService.getCurrentWorkerProfile(), this.listTasks()]);
    return buildDashboardSnapshot(worker, tasks);
  },

  async listTasks() {
    if (appConfig.MOCK_ENABLED) {
      return mockRuntime.listTasks();
    }

    const worker = await workerService.getCurrentWorkerProfile();
    const workOrders = await apiClient.request<BackendWorkOrderResponse[]>({
      path: "/work-orders",
      query: {
        assigned_worker_id: worker.id,
        limit: 200,
      },
    });

    const tasks = await Promise.all(workOrders.map((workOrder) => hydrateTask(workOrder)));
    const sortedTasks = sortTasks(tasks);
    sortedTasks.forEach((task) => {
      taskCache.set(task.id, task);
    });

    return sortedTasks;
  },

  async getTaskDetail(taskId: string) {
    if (appConfig.MOCK_ENABLED) {
      return mockRuntime.getTaskById(taskId);
    }

    const cached = taskCache.get(taskId);
    if (cached) {
      return cached;
    }

    const workOrder = await getWorkOrderById(taskId);
    return hydrateTask(workOrder);
  },

  async submitActionFeedback(payload: ActionFeedback) {
    if (appConfig.MOCK_ENABLED) {
      return mockRuntime.submitActionFeedback(payload);
    }

    const worker = await workerService.getCurrentWorkerProfile();
    const localAfterImages = payload.afterImages.map((asset) => asset.url);
    sessionAfterImages.set(payload.taskId, localAfterImages);

    const uploadFiles = payload.afterImages
      .map((asset) => asset.localPath ?? asset.url)
      .filter((path) => path.trim().length > 0)
      .map((path) => ({
        name: "after_images",
        uri: path,
      }));

    const structuredPayload = {
      before_images: payload.beforeImages.map((asset) => asset.url),
      after_images_preview: localAfterImages,
      action_type: payload.actionType,
      assistance_requested: payload.assistanceRequested,
      client_source: "mobile_uni_app",
      submitted_at: new Date().toISOString(),
    };

    await apiClient.upload<BackendWorkOrderFeedbackResponse>({
      path: `/work-orders/${payload.taskId}/feedback`,
      formData: {
        action_type: payload.actionType,
        remark: payload.remark,
        assistance_requested: payload.assistanceRequested,
        submitted_by_worker_id: worker.id,
        structured_payload: JSON.stringify(structuredPayload),
      },
      files: uploadFiles,
      fileFieldName: "after_images",
    });

    const refreshedWorkOrder = await getWorkOrderById(payload.taskId);
    const hydrated = await hydrateTask(refreshedWorkOrder);
    const updated: DispatchTask = {
      ...hydrated,
      afterImages: localAfterImages,
      backendStatus: "pending_review",
      status: "pending_review",
      guidance: payload.assistanceRequested ? "已发起支援申请，等待中控同步协助安排。" : hydrated.guidance,
      updatedAt: new Date().toISOString(),
    };

    taskCache.set(updated.id, updated);
    return updated;
  },

  clearCache() {
    hazardCache.clear();
    towerCache.clear();
    taskCache.clear();
    sessionAfterImages.clear();
  },
};
