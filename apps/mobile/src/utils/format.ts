import type { ActionType, HazardLevel, TaskStage, WorkerStatus } from "@/types/domain";

const levelMap: Record<HazardLevel, string> = {
  critical: "高危",
  high: "较高",
  medium: "中等",
  low: "常规",
};

const stageMap: Record<TaskStage, string> = {
  pending_accept: "待接单",
  in_progress: "执行中",
  pending_review: "待审核",
  completed: "已完成",
};

const workerStatusMap: Record<WorkerStatus, string> = {
  idle: "待命中",
  busy: "作业中",
  rest: "休息",
  offline: "离线",
};

const levelSubtitleMap: Record<HazardLevel, string> = {
  critical: "紧急高危",
  high: "较高风险",
  medium: "中等风险",
  low: "常规风险",
};

const actionTypeMap: Record<ActionType, string> = {
  cleared: "已清除",
  reinforced: "已加固",
  isolated: "已隔离",
  monitoring: "持续观察",
  other: "其他处置",
};

export const formatDistance = (distanceKm: number) => {
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)}m`;
  }

  return `${distanceKm.toFixed(1)}km`;
};

export const formatPercent = (value: number) => `${Math.round(value * 100)}%`;

export const formatLevelLabel = (level: HazardLevel) => levelMap[level];

export const formatLevelSubtitle = (level: HazardLevel) => levelSubtitleMap[level];

export const formatTaskStage = (stage: TaskStage) => stageMap[stage];

export const formatWorkerStatus = (status: WorkerStatus) => workerStatusMap[status];

export const formatActionType = (action: ActionType) => actionTypeMap[action];

export const formatCountdown = (seconds: number) => {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
};

export const formatRelativeTime = (iso: string) => {
  const delta = Date.now() - new Date(iso).getTime();
  const minutes = Math.max(1, Math.round(delta / 60000));

  if (minutes < 60) {
    return `${minutes} 分钟前`;
  }

  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `${hours} 小时前`;
  }

  const days = Math.round(hours / 24);
  return `${days} 天前`;
};

export const formatDateTime = (iso: string) => {
  const date = new Date(iso);

  return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes()
  ).padStart(2, "0")}`;
};
