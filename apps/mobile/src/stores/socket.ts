import { defineStore } from "pinia";
import { ref } from "vue";
import { socketService } from "@/services/socketService";
import type { DispatchTask, SocketEvent, WorkerProfile } from "@/types/domain";
import { useTasksStore } from "@/stores/tasks";
import { useWorkerStore } from "@/stores/worker";

export const useSocketStore = defineStore("socket", () => {
  const connected = ref(false);
  const latestEvent = ref<SocketEvent<any> | null>(null);
  const timeline = ref<SocketEvent<any>[]>([]);
  const subscribed = ref(false);
  let unsubscribe: (() => void) | null = null;

  const refreshTasksQuietly = async () => {
    try {
      await useTasksStore().refresh();
    } catch (err) {
      console.error("[socket-store:refreshTasks]", err);
    }
  };

  const handleEvent = async (event: SocketEvent<any>) => {
    latestEvent.value = event;
    timeline.value = [event, ...timeline.value].slice(0, 12);

    if (event.type === "connection-changed") {
      connected.value = Boolean(event.payload?.connected);
      if (connected.value) {
        await refreshTasksQuietly();
      }
      return;
    }

    if (event.type === "worker-status-changed") {
      const workerStore = useWorkerStore();
      const worker = event.payload?.worker as WorkerProfile | undefined;
      if (worker) {
        workerStore.mergeProfile(worker);
      }
      return;
    }

    if (event.type === "urgent-task-assigned" || event.type === "task-updated") {
      const tasksStore = useTasksStore();
      const task = event.payload?.task as DispatchTask | undefined;
      if (task) {
        await tasksStore.upsertTask(task);
        if (event.type === "urgent-task-assigned") {
          uni.showToast({
            title: "收到新派发工单",
            icon: "none",
          });
        }
      }
    }
  };

  const connect = () => {
    if (!subscribed.value) {
      unsubscribe = socketService.subscribe((event) => {
        void handleEvent(event);
      });
      subscribed.value = true;
    }

    socketService.connect();
  };

  const disconnect = () => {
    socketService.disconnect();
    connected.value = false;
  };

  const destroy = () => {
    unsubscribe?.();
    unsubscribe = null;
    subscribed.value = false;
  };

  return {
    connected,
    latestEvent,
    timeline,
    connect,
    disconnect,
    destroy,
  };
});
