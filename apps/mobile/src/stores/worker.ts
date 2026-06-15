import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { socketService } from "@/services/socketService";
import { workerService } from "@/services/workerService";
import { useDashboardStore } from "@/stores/dashboard";
import type { WorkerProfile, WorkerStatus } from "@/types/domain";

export const useWorkerStore = defineStore("worker", () => {
  const profile = ref<WorkerProfile | null>(null);
  const loading = ref(false);
  const error = ref("");

  const currentStatus = computed<WorkerStatus>(() => profile.value?.status ?? "idle");

  const bootstrap = async () => {
    loading.value = true;
    error.value = "";

    try {
      profile.value = await workerService.getCurrentWorkerProfile();
    } catch (err) {
      error.value = err instanceof Error ? err.message : "工人资料加载失败";
      throw err;
    } finally {
      loading.value = false;
    }
  };

  const mergeProfile = (nextProfile: WorkerProfile) => {
    profile.value = nextProfile;
    workerService.setCachedWorkerProfile(nextProfile);
  };

  const setStatus = async (status: WorkerStatus) => {
    if (!profile.value) {
      await bootstrap();
    }

    if (!profile.value) {
      return;
    }

    profile.value = {
      ...profile.value,
      status,
    };

    const updated = await workerService.updateWorkerStatus(status);
    mergeProfile(updated);
    useDashboardStore().mergeWorker(updated);
    socketService.pushWorkerStatusChange(status, updated);
  };

  return {
    profile,
    loading,
    error,
    currentStatus,
    bootstrap,
    mergeProfile,
    setStatus,
  };
});
