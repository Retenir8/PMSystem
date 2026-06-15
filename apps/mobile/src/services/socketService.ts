import { appConfig } from "@/config/env";
import { apiClient } from "@/services/apiClient";
import { mockRuntime } from "@/services/mockRuntime";
import { taskService } from "@/services/taskService";
import { workerService } from "@/services/workerService";
import type { DispatchTask, SocketEvent, WorkerProfile, WorkerStatus } from "@/types/domain";

type Subscriber = (event: SocketEvent<any>) => void;

class MobileSocketService {
  private subscribers = new Set<Subscriber>();

  private connected = false;

  private feedTimer: ReturnType<typeof setInterval> | null = null;

  private socketTask: UniNamespace.SocketTask | null = null;

  private connectionAttemptId = 0;

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  private reconnectDelayMs = 1_500;

  private manuallyDisconnected = false;

  subscribe(callback: Subscriber) {
    this.subscribers.add(callback);

    return () => {
      this.subscribers.delete(callback);
    };
  }

  connect() {
    if (appConfig.MOCK_ENABLED) {
      this.connectMock();
      return;
    }

    this.manuallyDisconnected = false;
    void this.connectLive();
  }

  disconnect() {
    if (appConfig.MOCK_ENABLED) {
      this.disconnectMock();
      return;
    }

    this.manuallyDisconnected = true;
    this.connectionAttemptId += 1;
    this.clearReconnectTimer();
    this.socketTask?.close({
      code: 1000,
      reason: "manual disconnect",
    });
    this.socketTask = null;
    this.connected = false;
    this.emitConnectionChanged(false, apiClient.buildSocketBaseUrl(), "live");
  }

  publish(event: SocketEvent<any>) {
    if (appConfig.MOCK_ENABLED) {
      this.emit(event);
    }
  }

  pushWorkerStatusChange(status: WorkerStatus, worker: WorkerProfile) {
    if (!appConfig.MOCK_ENABLED) {
      return;
    }

    this.emit({
      type: "worker-status-changed",
      at: new Date().toISOString(),
      payload: {
        status,
        worker,
      },
    });
  }

  pushTaskUpdated(task: DispatchTask) {
    if (!appConfig.MOCK_ENABLED) {
      return;
    }

    this.emit({
      type: "task-updated",
      at: new Date().toISOString(),
      payload: {
        task,
      },
    });
  }

  private async connectLive() {
    if (this.connected || this.socketTask) {
      return;
    }

    const attemptId = ++this.connectionAttemptId;

    try {
      const workerId = await workerService.getCurrentWorkerId();
      const socketUrl = `${apiClient.buildSocketBaseUrl()}/workers/${encodeURIComponent(workerId)}`;
      const socketTask = uni.connectSocket({
        url: socketUrl,
        complete: () => undefined,
      });
      this.socketTask = socketTask;

      socketTask.onOpen(() => {
        if (attemptId !== this.connectionAttemptId) {
          return;
        }

        this.connected = true;
        this.reconnectDelayMs = 1_500;
        this.clearReconnectTimer();
        this.emitConnectionChanged(true, socketUrl, "live");
      });

      socketTask.onClose(() => {
        if (attemptId !== this.connectionAttemptId) {
          return;
        }

        this.connected = false;
        if (this.socketTask === socketTask) {
          this.socketTask = null;
        }
        this.emitConnectionChanged(false, socketUrl, "live");
        this.scheduleReconnect(socketUrl);
      });

      socketTask.onError((error) => {
        if (attemptId !== this.connectionAttemptId) {
          return;
        }

        this.connected = false;
        if (this.socketTask === socketTask) {
          this.socketTask = null;
        }
        this.emit({
          type: "connection-changed",
          at: new Date().toISOString(),
          payload: {
            connected: false,
            url: socketUrl,
            mode: "live",
            error: typeof error?.errMsg === "string" ? error.errMsg : "Socket connection failed",
          },
        });
        this.scheduleReconnect(socketUrl);
      });

      socketTask.onMessage((message) => {
        if (attemptId !== this.connectionAttemptId) {
          return;
        }

        void this.handleLiveMessage(message.data);
      });
    } catch (error) {
      this.connected = false;
      this.socketTask = null;
      const socketBaseUrl = apiClient.buildSocketBaseUrl();
      this.emit({
        type: "connection-changed",
        at: new Date().toISOString(),
        payload: {
          connected: false,
          url: socketBaseUrl,
          mode: "live",
          error: error instanceof Error ? error.message : "Socket bootstrap failed",
        },
      });
      this.scheduleReconnect(socketBaseUrl);
    }
  }

  private clearReconnectTimer() {
    if (!this.reconnectTimer) {
      return;
    }

    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private scheduleReconnect(url: string) {
    if (this.manuallyDisconnected || appConfig.MOCK_ENABLED || this.reconnectTimer) {
      return;
    }

    const delayMs = this.reconnectDelayMs;
    this.reconnectDelayMs = Math.min(Math.round(this.reconnectDelayMs * 1.8), 30_000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connectLive();
    }, delayMs);

    this.emit({
      type: "connection-changed",
      at: new Date().toISOString(),
      payload: {
        connected: false,
        url,
        mode: "live",
        retrying: true,
        retryDelayMs: delayMs,
      },
    });
  }

  private readWorkOrderId(payload: Record<string, unknown> | undefined) {
    if (!payload) {
      return "";
    }

    const value = payload.workOrderId ?? payload.work_order_id ?? payload.taskId ?? payload.id;
    return typeof value === "string" ? value : "";
  }

  private async handleLiveMessage(rawData: string | ArrayBuffer) {
    const data = typeof rawData === "string" ? rawData : "";

    try {
      const event = JSON.parse(data) as {
        type?: string;
        payload?: Record<string, unknown>;
      };

      if (event.type === "work_order_assigned" || event.type === "task_assigned") {
        const workOrderId = this.readWorkOrderId(event.payload);
        if (!workOrderId) {
          return;
        }

        const task = await taskService.getTaskDetail(workOrderId);
        if (!task) {
          return;
        }

        this.emit({
          type: "urgent-task-assigned",
          at: new Date().toISOString(),
          payload: {
            task,
          },
        });
      }
    } catch {
      this.emit({
        type: "connection-changed",
        at: new Date().toISOString(),
        payload: {
          connected: this.connected,
          url: apiClient.buildSocketBaseUrl(),
          mode: "live",
          error: "Received an invalid socket message payload",
        },
      });
    }
  }

  private connectMock() {
    if (this.connected) {
      return;
    }

    this.connected = true;
    this.emitConnectionChanged(true, appConfig.WS_URL, "mock");

    if (!this.feedTimer) {
      this.feedTimer = setInterval(() => {
        const urgentTask = mockRuntime.peekUrgentTask();
        if (urgentTask) {
          this.emit({
            type: "urgent-task-assigned",
            at: new Date().toISOString(),
            payload: {
              task: urgentTask,
            },
          });
        }
      }, 24_000);
    }
  }

  private disconnectMock() {
    if (!this.connected) {
      return;
    }

    this.connected = false;
    if (this.feedTimer) {
      clearInterval(this.feedTimer);
      this.feedTimer = null;
    }

    this.emitConnectionChanged(false, appConfig.WS_URL, "mock");
  }

  private emitConnectionChanged(connected: boolean, url: string, mode: "mock" | "live") {
    this.emit({
      type: "connection-changed",
      at: new Date().toISOString(),
      payload: {
        connected,
        url,
        mode,
      },
    });
  }

  private emit(event: SocketEvent<any>) {
    this.subscribers.forEach((subscriber) => subscriber(event));
  }
}

export const socketService = new MobileSocketService();
