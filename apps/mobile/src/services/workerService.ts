import { appConfig } from "@/config/env";
import { apiClient } from "@/services/apiClient";
import { mapWorkerResponseToProfile } from "@/services/backendMappers";
import { mockRuntime } from "@/services/mockRuntime";
import type { BackendWorkerResponse } from "@/types/backend";
import type { WorkerMetrics, WorkerProfile, WorkerStatus } from "@/types/domain";

let cachedProfile: WorkerProfile | null = null;
let resolvingProfile: Promise<WorkerProfile> | null = null;

const preserveMetrics = (profile: WorkerProfile | null): Partial<WorkerMetrics> | undefined => {
  if (!profile) {
    return undefined;
  }

  return profile.metrics;
};

const fetchWorkerById = (workerId: string) =>
  apiClient.request<BackendWorkerResponse>({
    path: `/workers/${workerId}`,
  });

const listWorkers = () =>
  apiClient.request<BackendWorkerResponse[]>({
    path: "/workers",
    query: {
      limit: 200,
    },
  });

const resolveConfiguredWorker = async () => {
  if (appConfig.WORKER_ID.trim().length > 0) {
    return fetchWorkerById(appConfig.WORKER_ID.trim());
  }

  const workers = await listWorkers();
  if (workers.length === 0) {
    throw new Error("Backend returned no workers. Please seed workers before starting the mobile app.");
  }

  const configuredEmployeeCode = appConfig.WORKER_EMPLOYEE_CODE.trim();
  if (configuredEmployeeCode.length > 0) {
    const matchedWorker = workers.find((worker) => worker.employee_code === configuredEmployeeCode);
    if (matchedWorker) {
      return fetchWorkerById(matchedWorker.id);
    }
  }

  const defaultWorker = workers.find((worker) => worker.employee_code === "JN-WK-001");
  if (defaultWorker) {
    return fetchWorkerById(defaultWorker.id);
  }

  return fetchWorkerById(workers[0].id);
};

const syncCachedProfile = (profile: WorkerProfile) => {
  cachedProfile = profile;
  return profile;
};

const loadCurrentWorkerProfile = async () => {
  const worker = await resolveConfiguredWorker();
  return syncCachedProfile(mapWorkerResponseToProfile(worker, preserveMetrics(cachedProfile)));
};

export const workerService = {
  async getCurrentWorkerProfile() {
    if (appConfig.MOCK_ENABLED) {
      return mockRuntime.getWorkerProfile();
    }

    if (cachedProfile) {
      return cachedProfile;
    }

    if (!resolvingProfile) {
      resolvingProfile = loadCurrentWorkerProfile().finally(() => {
        resolvingProfile = null;
      });
    }

    return resolvingProfile;
  },

  getCachedWorkerProfile() {
    return cachedProfile;
  },

  async getCurrentWorkerId() {
    const profile = await this.getCurrentWorkerProfile();
    return profile.id;
  },

  setCachedWorkerProfile(profile: WorkerProfile) {
    return syncCachedProfile(profile);
  },

  clearCache() {
    cachedProfile = null;
    resolvingProfile = null;
  },

  async updateWorkerStatus(status: WorkerStatus) {
    if (appConfig.MOCK_ENABLED) {
      const next = await mockRuntime.updateWorkerStatus(status);
      cachedProfile = next;
      return next;
    }

    const workerId = await this.getCurrentWorkerId();
    const worker = await apiClient.request<BackendWorkerResponse>({
      path: `/workers/${workerId}/status`,
      method: "PATCH",
      data: {
        status,
      },
    });

    return syncCachedProfile(mapWorkerResponseToProfile(worker, preserveMetrics(cachedProfile)));
  },

  async syncCurrentWorkerLocation(payload: {
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
    speedKmh?: number;
    source?: string;
  }) {
    if (appConfig.MOCK_ENABLED) {
      return this.getCurrentWorkerProfile();
    }

    const workerId = await this.getCurrentWorkerId();
    const worker = await apiClient.request<BackendWorkerResponse>({
      path: `/workers/${workerId}/location`,
      method: "POST",
      data: {
        latitude: payload.latitude,
        longitude: payload.longitude,
        accuracy_meters: payload.accuracyMeters,
        speed_kmh: payload.speedKmh,
        source: payload.source ?? "gps",
      },
    });

    return syncCachedProfile(mapWorkerResponseToProfile(worker, preserveMetrics(cachedProfile)));
  },
};
