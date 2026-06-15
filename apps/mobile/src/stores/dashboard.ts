import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { buildDashboardSnapshot } from "@/services/dashboardAggregator";
import { taskService } from "@/services/taskService";
import type { DispatchTask, WarningBrief, WorkerProfile } from "@/types/domain";

export const useDashboardStore = defineStore("dashboard", () => {
  const worker = ref<WorkerProfile | null>(null);
  const urgentTask = ref<DispatchTask | null>(null);
  const warnings = ref<WarningBrief[]>([]);
  const loading = ref(false);
  const error = ref("");

  const metrics = computed(() => worker.value?.metrics ?? null);

  const refresh = async (nextWorker?: WorkerProfile | null, nextTasks?: DispatchTask[]) => {
    loading.value = true;
    error.value = "";

    try {
      if (nextWorker) {
        const snapshot = buildDashboardSnapshot(nextWorker, nextTasks ?? []);
        worker.value = snapshot.worker;
        urgentTask.value = snapshot.urgentTask;
        warnings.value = snapshot.warnings;
        return snapshot;
      }

      const snapshot = await taskService.getDashboardSnapshot();
      worker.value = snapshot.worker;
      urgentTask.value = snapshot.urgentTask;
      warnings.value = snapshot.warnings;
      return snapshot;
    } catch (err) {
      error.value = err instanceof Error ? err.message : "工作台数据加载失败";
      throw err;
    } finally {
      loading.value = false;
    }
  };

  const setUrgentTask = (task: DispatchTask | null) => {
    urgentTask.value = task;
  };

  const mergeWorker = (profile: WorkerProfile) => {
    worker.value = profile;
  };

  return {
    worker,
    urgentTask,
    warnings,
    loading,
    error,
    metrics,
    refresh,
    setUrgentTask,
    mergeWorker,
  };
});
