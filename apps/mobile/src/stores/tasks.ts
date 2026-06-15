import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { taskService } from "@/services/taskService";
import { useDashboardStore } from "@/stores/dashboard";
import { useWorkerStore } from "@/stores/worker";
import type { ActionFeedback, DispatchTask, TaskStage } from "@/types/domain";

const stageOrder: Record<TaskStage, number> = {
  pending_accept: 0,
  in_progress: 1,
  pending_review: 2,
  completed: 3,
};

const sortTasks = (items: DispatchTask[]) =>
  [...items].sort((left, right) => {
    if (stageOrder[left.status] !== stageOrder[right.status]) {
      return stageOrder[left.status] - stageOrder[right.status];
    }

    const levelOrder = {
      critical: 4,
      high: 3,
      medium: 2,
      low: 1,
    } as const;

    if (levelOrder[left.level] !== levelOrder[right.level]) {
      return levelOrder[right.level] - levelOrder[left.level];
    }

    return left.distanceKm - right.distanceKm;
  });

export const useTasksStore = defineStore("tasks", () => {
  const tasks = ref<DispatchTask[]>([]);
  const loading = ref(false);
  const error = ref("");

  const syncDashboard = async () => {
    const workerStore = useWorkerStore();
    const dashboardStore = useDashboardStore();
    if (!workerStore.profile) {
      return;
    }

    const snapshot = await dashboardStore.refresh(workerStore.profile, tasks.value);
    workerStore.mergeProfile(snapshot.worker);
  };

  const refresh = async () => {
    loading.value = true;
    error.value = "";

    try {
      tasks.value = sortTasks(await taskService.listTasks());
      await syncDashboard();
    } catch (err) {
      error.value = err instanceof Error ? err.message : "工单列表加载失败";
      throw err;
    } finally {
      loading.value = false;
    }
  };

  const upsertTask = async (task: DispatchTask) => {
    const index = tasks.value.findIndex((item) => item.id === task.id);
    if (index === -1) {
      tasks.value = sortTasks([task, ...tasks.value]);
    } else {
      const next = [...tasks.value];
      next.splice(index, 1, task);
      tasks.value = sortTasks(next);
    }

    await syncDashboard();
  };

  const getTasksByStage = (stage: TaskStage) => tasks.value.filter((task) => task.status === stage);

  const tasksByStage = computed(() => ({
    pending_accept: getTasksByStage("pending_accept"),
    in_progress: getTasksByStage("in_progress"),
    pending_review: getTasksByStage("pending_review"),
    completed: getTasksByStage("completed"),
  }));

  const findTask = async (taskId: string) => {
    const cached = tasks.value.find((task) => task.id === taskId);
    if (cached) {
      return cached;
    }

    return taskService.getTaskDetail(taskId);
  };

  const submitAction = async (payload: ActionFeedback) => {
    const updated = await taskService.submitActionFeedback(payload);
    await upsertTask(updated);
    return updated;
  };

  return {
    tasks,
    loading,
    error,
    tasksByStage,
    refresh,
    upsertTask,
    findTask,
    submitAction,
  };
});
