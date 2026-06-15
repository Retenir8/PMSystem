<script setup lang="ts">
import { computed, ref } from "vue";
import GlassPanel from "@/components/GlassPanel.vue";
import SectionHeader from "@/components/SectionHeader.vue";
import TaskCard from "@/components/TaskCard.vue";
import { useTasksStore } from "@/stores/tasks";
import type { DispatchTask, TaskStage } from "@/types/domain";

const emit = defineEmits<{
  (event: "open-task", taskId: string): void;
}>();

const tasksStore = useTasksStore();
const currentStage = ref<TaskStage>("pending_accept");

const stageItems: { label: string; value: TaskStage }[] = [
  { label: "待接单", value: "pending_accept" },
  { label: "执行中", value: "in_progress" },
  { label: "待审核", value: "pending_review" },
  { label: "已完成", value: "completed" },
];

const currentTasks = computed(() => tasksStore.tasksByStage[currentStage.value]);

const openTask = (task: DispatchTask) => {
  emit("open-task", task.id);
};
</script>

<template>
  <view class="task-tab">
    <SectionHeader title="工单中心" hint="承接中控派发与闭环审核" />

    <view class="task-tab__stage-bar glass-panel">
      <view
        v-for="stage in stageItems"
        :key="stage.value"
        class="task-tab__stage-pill"
        :class="{ 'task-tab__stage-pill--active': currentStage === stage.value }"
        @tap="currentStage = stage.value"
      >
        <text>{{ stage.label }}</text>
        <text class="task-tab__stage-count">{{ tasksStore.tasksByStage[stage.value].length }}</text>
      </view>
    </view>

    <view v-if="currentTasks.length" class="task-tab__list">
      <TaskCard v-for="task in currentTasks" :key="task.id" :task="task" @open="openTask" />
    </view>

    <GlassPanel v-else padding="lg">
      <view class="task-tab__empty">
        <uv-icon name="checkmark-circle" size="28" color="#087F6F" />
        <text class="task-tab__empty-title">当前阶段暂无工单</text>
        <text class="task-tab__empty-desc">当新的调度任务到达后，会通过 WebSocket 直接推送到这里。</text>
      </view>
    </GlassPanel>
  </view>
</template>

<style scoped lang="scss">
.task-tab {
  display: flex;
  flex-direction: column;
  gap: 22rpx;
}

.task-tab__stage-bar {
  display: flex;
  gap: 12rpx;
  padding: 14rpx;
}

.task-tab__stage-pill {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: 8rpx;
  padding: 18rpx 10rpx;
  border-radius: 26rpx;
  justify-content: center;
  color: var(--pm-text-soft);
  font-size: 22rpx;
  background: transparent;
}

.task-tab__stage-pill--active {
  color: var(--pm-text);
  background: linear-gradient(180deg, rgba(8, 127, 111, 0.24), rgba(8, 127, 111, 0.1));
}

.task-tab__stage-count {
  color: inherit;
  font-size: 30rpx;
  font-weight: 700;
}

.task-tab__list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.task-tab__empty {
  display: flex;
  min-height: 260rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16rpx;
  text-align: center;
}

.task-tab__empty-title {
  color: var(--pm-text);
  font-size: 28rpx;
  font-weight: 600;
}

.task-tab__empty-desc {
  max-width: 480rpx;
  color: var(--pm-text-soft);
  font-size: 22rpx;
  line-height: 1.6;
}
</style>
