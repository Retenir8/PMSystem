<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import ActionButton from "@/components/ActionButton.vue";
import DataWidget from "@/components/DataWidget.vue";
import GlassPanel from "@/components/GlassPanel.vue";
import SectionHeader from "@/components/SectionHeader.vue";
import StatusHeroCard from "@/components/StatusHeroCard.vue";
import { useDashboardStore } from "@/stores/dashboard";
import { useWorkerStore } from "@/stores/worker";
import type { WorkerStatus } from "@/types/domain";
import { formatCountdown, formatPercent, formatRelativeTime, formatWorkerStatus } from "@/utils/format";

const emit = defineEmits<{
  (event: "open-task", taskId: string): void;
  (event: "open-report"): void;
  (event: "open-nearby"): void;
  (event: "open-knowledge"): void;
}>();

const workerStore = useWorkerStore();
const dashboardStore = useDashboardStore();
const tick = ref(0);
let timer: ReturnType<typeof setInterval> | null = null;

const statusOptions: { label: string; value: WorkerStatus }[] = [
  { label: "待命中", value: "idle" },
  { label: "作业中", value: "busy" },
  { label: "休息", value: "rest" },
];

const metrics = computed(() => dashboardStore.metrics);
const urgentTask = computed(() => dashboardStore.urgentTask);
const warnings = computed(() => dashboardStore.warnings);
const remainingCountdown = computed(() => {
  if (!urgentTask.value) {
    return "00:00";
  }

  return formatCountdown(Math.max(urgentTask.value.countdownSeconds - tick.value, 0));
});

const heroTone = computed(() => (urgentTask.value?.level === "critical" ? "red" : "green"));

const setStatus = async (status: WorkerStatus) => {
  await workerStore.setStatus(status);
  if (workerStore.profile) {
    dashboardStore.mergeWorker(workerStore.profile);
  }
};

watch(
  () => urgentTask.value?.id,
  () => {
    tick.value = 0;
  }
);

onMounted(() => {
  timer = setInterval(() => {
    tick.value += 1;
  }, 1000);
});

onBeforeUnmount(() => {
  if (timer) {
    clearInterval(timer);
  }
});
</script>

<template>
  <view class="dashboard-tab">
    <StatusHeroCard
      :tone="heroTone"
      :icon="heroTone === 'red' ? 'warning' : 'checkmark-circle'"
      :headline="urgentTask ? remainingCountdown : '巡检就绪'"
      :subtitle="urgentTask ? 'EMERGENCY TASK' : 'SHIFT READY'"
      :title="
        urgentTask
          ? `${urgentTask.towerCode} · ${urgentTask.title}`
          : `${workerStore.profile?.teamName ?? '巡检班组'} 当前处于 ${formatWorkerStatus(workerStore.currentStatus)}`
      "
      :badge="workerStore.profile ? formatWorkerStatus(workerStore.currentStatus) : '未同步'"
      :helper="urgentTask ? urgentTask.weatherHint : '等待中控派发或主动上报新隐患'"
    >
      <view class="dashboard-tab__status-row">
        <view
          v-for="option in statusOptions"
          :key="option.value"
          class="dashboard-tab__status-pill"
          :class="{ 'dashboard-tab__status-pill--active': workerStore.currentStatus === option.value }"
          @tap="setStatus(option.value)"
        >
          {{ option.label }}
        </view>
      </view>
      <view v-if="urgentTask" class="dashboard-tab__hero-link" @tap="emit('open-task', urgentTask.id)">查看紧急工单详情</view>
    </StatusHeroCard>

    <view class="dashboard-tab__metrics">
      <DataWidget
        label="今日巡检"
        :value="metrics?.completedToday ?? 0"
        badge="Live"
        helper="当前班次已完成的现场任务"
        tone="green"
      />
      <DataWidget
        label="待办高危"
        :value="metrics?.criticalPending ?? 0"
        badge="Priority"
        helper="需优先闭环的高危隐患"
        tone="red"
      />
      <DataWidget
        label="按时完成率"
        :value="metrics ? Number(formatPercent(metrics.onTimeRate).replace('%', '')) : 0"
        suffix="%"
        badge="Month"
        helper="与中控绩效看板保持一致"
      />
    </view>

    <SectionHeader title="快捷操作" hint="现场数据采集与知识辅助" />
    <view class="dashboard-tab__quick-grid">
      <view class="dashboard-tab__quick-card glass-panel" @tap="emit('open-report')">
        <uv-icon name="camera" size="24" color="#B91C1C" />
        <text class="dashboard-tab__quick-title">一键上报</text>
        <text class="dashboard-tab__quick-desc">调起相机并自动挂载位置</text>
      </view>
      <view class="dashboard-tab__quick-card glass-panel" @tap="emit('open-nearby')">
        <uv-icon name="map" size="24" color="#087F6F" />
        <text class="dashboard-tab__quick-title">附近塔台</text>
        <text class="dashboard-tab__quick-desc">结合 GPS 查看周边设备</text>
      </view>
      <view class="dashboard-tab__quick-card glass-panel" @tap="emit('open-knowledge')">
        <uv-icon name="search" size="24" color="#087F6F" />
        <text class="dashboard-tab__quick-title">知识库检索</text>
        <text class="dashboard-tab__quick-desc">让智能体给出现场建议</text>
      </view>
    </view>

    <SectionHeader title="最新预警" hint="现场与中控同步更新" />
    <view class="dashboard-tab__warning-list">
      <GlassPanel v-for="warning in warnings" :key="warning.id" :tone="warning.level === 'critical' ? 'red' : 'neutral'" padding="md">
        <view class="dashboard-tab__warning-row">
          <view class="dashboard-tab__warning-icon pulse-danger">
            <uv-icon name="warning" size="16" color="#ffffff" />
          </view>
          <view class="dashboard-tab__warning-content">
            <text class="dashboard-tab__warning-title">{{ warning.title }}</text>
            <text class="dashboard-tab__warning-desc">{{ warning.description }}</text>
          </view>
          <text class="dashboard-tab__warning-time">{{ formatRelativeTime(warning.issuedAt) }}</text>
        </view>
      </GlassPanel>
    </view>

    <ActionButton v-if="urgentTask" label="继续处理当前紧急工单" icon="arrow-right" @click="emit('open-task', urgentTask.id)" />
  </view>
</template>

<style scoped lang="scss">
.dashboard-tab {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.dashboard-tab__status-row {
  display: flex;
  flex-wrap: wrap;
  gap: 14rpx;
  margin-top: 8rpx;
}

.dashboard-tab__status-pill {
  padding: 14rpx 20rpx;
  border-radius: 999rpx;
  color: var(--pm-text-soft);
  font-size: 22rpx;
  background: rgba(8, 127, 111, 0.1);
}

.dashboard-tab__status-pill--active {
  color: #ffffff;
  background: linear-gradient(135deg, #087f6f, #06695d);
}

.dashboard-tab__hero-link {
  align-self: flex-start;
  margin-top: 8rpx;
  padding: 12rpx 18rpx;
  border-radius: 999rpx;
  color: var(--pm-text);
  font-size: 22rpx;
  background: rgba(8, 127, 111, 0.12);
}

.dashboard-tab__metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18rpx;
}

.dashboard-tab__metrics :deep(.glass-panel:last-child) {
  grid-column: span 2;
}

.dashboard-tab__quick-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16rpx;
}

.dashboard-tab__quick-card {
  display: flex;
  min-height: 220rpx;
  flex-direction: column;
  justify-content: space-between;
  padding: 24rpx 20rpx;
  background-color: transparent;
  text-align: left;
  border-radius: var(--pm-radius-lg);
}

.dashboard-tab__quick-title {
  color: var(--pm-text);
  font-size: 26rpx;
  font-weight: 600;
}

.dashboard-tab__quick-desc {
  color: var(--pm-text-soft);
  font-size: 20rpx;
  line-height: 1.6;
}

.dashboard-tab__warning-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.dashboard-tab__warning-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.dashboard-tab__warning-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 64rpx;
  height: 64rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: rgba(185, 28, 28, 0.22);
}

.dashboard-tab__warning-content {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6rpx;
}

.dashboard-tab__warning-title {
  color: var(--pm-text);
  font-size: 26rpx;
  font-weight: 600;
}

.dashboard-tab__warning-desc {
  color: var(--pm-text-soft);
  font-size: 22rpx;
  line-height: 1.5;
}

.dashboard-tab__warning-time {
  color: var(--pm-text-soft);
  font-size: 20rpx;
}
</style>
