import type { DashboardSnapshot, DispatchTask, WarningBrief, WorkerMetrics, WorkerProfile } from "@/types/domain";

const levelWeight = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
} as const;

const isThisMonth = (iso: string) => {
  const date = new Date(iso);
  const now = new Date();

  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
};

const isToday = (iso: string) => {
  const date = new Date(iso);
  const now = new Date();

  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
};

const buildWarnings = (tasks: DispatchTask[]): WarningBrief[] =>
  tasks
    .filter((task) => task.status !== "completed")
    .sort((left, right) => {
      const levelDelta = levelWeight[right.level] - levelWeight[left.level];
      if (levelDelta !== 0) {
        return levelDelta;
      }

      return left.countdownSeconds - right.countdownSeconds;
    })
    .slice(0, 3)
    .map((task) => ({
      id: `warning-${task.id}`,
      title: `${task.towerCode} ${task.title}`,
      description: task.summary,
      level: task.level,
      issuedAt: task.issuedAt,
    }));

const buildMetrics = (worker: WorkerProfile, tasks: DispatchTask[]): WorkerMetrics => {
  const closedTasks = tasks.filter((task) => task.status === "completed");
  const monthlyClosedTasks = closedTasks.filter((task) => isThisMonth(task.updatedAt));
  const todayClosedTasks = closedTasks.filter((task) => isToday(task.updatedAt));
  const pendingHighRiskCount = tasks.filter((task) => task.status !== "completed" && (task.level === "critical" || task.level === "high")).length;

  const onTimeCandidates = closedTasks.filter((task) => task.expectedFinishAt.trim().length > 0);
  const onTimeCount = onTimeCandidates.filter((task) => {
    const deadline = new Date(task.expectedFinishAt).getTime();
    const completedAt = new Date(task.updatedAt).getTime();
    return Number.isFinite(deadline) && Number.isFinite(completedAt) && completedAt <= deadline;
  }).length;

  const onTimeRate =
    onTimeCandidates.length > 0
      ? Number((onTimeCount / onTimeCandidates.length).toFixed(2))
      : worker.metrics.onTimeRate;

  return {
    mitigatedCountMonth: monthlyClosedTasks.length,
    onTimeRate,
    completedToday: todayClosedTasks.length,
    criticalPending: pendingHighRiskCount,
  };
};

export const buildDashboardSnapshot = (
  worker: WorkerProfile,
  tasks: DispatchTask[]
): DashboardSnapshot => {
  const urgentTask =
    [...tasks]
      .filter((task) => task.status !== "completed")
      .sort((left, right) => {
        const levelDelta = levelWeight[right.level] - levelWeight[left.level];
        if (levelDelta !== 0) {
          return levelDelta;
        }

        return left.countdownSeconds - right.countdownSeconds;
      })[0] ?? null;

  const metrics = buildMetrics(worker, tasks);

  return {
    worker: {
      ...worker,
      metrics,
    },
    urgentTask,
    warnings: buildWarnings(tasks),
  };
};
