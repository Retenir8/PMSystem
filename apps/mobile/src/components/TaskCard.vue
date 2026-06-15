<script setup lang="ts">
import GlassPanel from "@/components/GlassPanel.vue";
import type { DispatchTask } from "@/types/domain";
import { formatDateTime, formatDistance, formatLevelLabel, formatTaskStage } from "@/utils/format";

const emit = defineEmits<{
  (event: "open", task: DispatchTask): void;
}>();

defineProps<{
  task: DispatchTask;
}>();
</script>

<template>
  <view class="task-card-button" @tap="emit('open', task)">
    <GlassPanel :tone="task.level === 'critical' ? 'red' : task.level === 'high' ? 'green' : 'neutral'" padding="md">
      <view class="task-card">
        <view class="task-card__top">
          <view>
            <text class="task-card__tower">{{ task.towerCode }}</text>
            <text class="task-card__name">{{ task.title }}</text>
          </view>
          <view class="task-card__chips">
            <text class="task-card__chip" :class="`task-card__chip--${task.level}`">{{ formatLevelLabel(task.level) }}</text>
            <text class="task-card__chip">{{ formatTaskStage(task.status) }}</text>
          </view>
        </view>
        <text class="task-card__summary">{{ task.summary }}</text>
        <view class="task-card__meta">
          <view class="task-card__meta-item">
            <uv-icon name="map" size="14" color="rgba(18,59,54,0.62)" />
            <text>{{ formatDistance(task.distanceKm) }}</text>
          </view>
          <view class="task-card__meta-item">
            <uv-icon name="clock" size="14" color="rgba(18,59,54,0.62)" />
            <text>{{ formatDateTime(task.expectedFinishAt) }}</text>
          </view>
          <view class="task-card__meta-item">
            <uv-icon name="arrow-right" size="14" color="rgba(18,59,54,0.62)" />
            <text>查看详情</text>
          </view>
        </view>
      </view>
    </GlassPanel>
  </view>
</template>

<style scoped lang="scss">
.task-card-button {
  display: block;
  width: 100%;
  background: transparent;
  text-align: left;
}

.task-card {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.task-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.task-card__tower {
  display: block;
  color: var(--pm-text-soft);
  font-size: 22rpx;
}

.task-card__name {
  display: block;
  margin-top: 8rpx;
  color: var(--pm-text);
  font-size: 30rpx;
  font-weight: 700;
}

.task-card__summary {
  color: var(--pm-text-muted);
  font-size: 24rpx;
  line-height: 1.6;
}

.task-card__chips {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.task-card__chip {
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
  color: var(--pm-text);
  font-size: 20rpx;
  text-align: center;
  background: rgba(8, 127, 111, 0.1);
}

.task-card__chip--critical {
  background: rgba(185, 28, 28, 0.2);
  color: var(--pm-red);
}

.task-card__chip--high {
  background: rgba(169, 92, 0, 0.18);
  color: var(--pm-gold);
}

.task-card__chip--medium {
  background: rgba(8, 127, 111, 0.14);
  color: var(--pm-green);
}

.task-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 18rpx 20rpx;
}

.task-card__meta-item {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  color: var(--pm-text-soft);
  font-size: 22rpx;
}
</style>
