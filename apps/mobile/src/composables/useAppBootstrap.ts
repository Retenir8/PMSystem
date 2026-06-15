import { ref } from "vue";
import { useDashboardStore } from "@/stores/dashboard";
import { useSocketStore } from "@/stores/socket";
import { useTasksStore } from "@/stores/tasks";
import { useWorkerStore } from "@/stores/worker";

const booted = ref(false);
const booting = ref(false);
const bootError = ref("");

export const useAppBootstrap = () => {
  const workerStore = useWorkerStore();
  const dashboardStore = useDashboardStore();
  const tasksStore = useTasksStore();
  const socketStore = useSocketStore();

  const bootstrap = async () => {
    if (booted.value || booting.value) {
      return;
    }

    booting.value = true;
    bootError.value = "";

    try {
      await workerStore.bootstrap();
      socketStore.connect();
      await tasksStore.refresh();
      if (workerStore.profile) {
        const snapshot = await dashboardStore.refresh(workerStore.profile, tasksStore.tasks);
        workerStore.mergeProfile(snapshot.worker);
      }
      booted.value = true;
    } catch (err) {
      bootError.value = err instanceof Error ? err.message : "应用初始化失败";
      throw err;
    } finally {
      booting.value = false;
    }
  };

  return {
    booted,
    booting,
    bootError,
    bootstrap,
  };
};
