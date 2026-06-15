<script setup lang="ts">
import GlassPanel from "@/components/GlassPanel.vue";
import MetricNumber from "@/components/MetricNumber.vue";

withDefaults(
  defineProps<{
    label: string;
    value: number;
    suffix?: string;
    helper?: string;
    badge?: string;
    tone?: "neutral" | "green" | "red";
    precision?: number;
  }>(),
  {
    suffix: "",
    helper: "",
    badge: "",
    tone: "neutral",
    precision: 0,
  }
);
</script>

<template>
  <GlassPanel :tone="tone" padding="md">
    <view class="widget">
      <view class="widget__top">
        <text class="widget__label">{{ label }}</text>
        <text v-if="badge" class="widget__badge" :class="`widget__badge--${tone}`">{{ badge }}</text>
      </view>
      <MetricNumber :value="value" :suffix="suffix" :tone="tone" :precision="precision" />
      <text v-if="helper" class="widget__helper">{{ helper }}</text>
    </view>
  </GlassPanel>
</template>

<style scoped lang="scss">
.widget {
  display: flex;
  min-height: 160rpx;
  flex-direction: column;
  justify-content: space-between;
  gap: 18rpx;
}

.widget__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.widget__label {
  color: var(--pm-text-soft);
  font-size: 22rpx;
  letter-spacing: 1rpx;
}

.widget__helper {
  color: var(--pm-text-muted);
  font-size: 22rpx;
}

.widget__badge {
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
  font-size: 20rpx;
  color: var(--pm-text);
  background: rgba(8, 127, 111, 0.1);
}

.widget__badge--green {
  background: rgba(8, 127, 111, 0.18);
  color: var(--pm-green);
}

.widget__badge--red {
  background: rgba(185, 28, 28, 0.2);
  color: var(--pm-red);
}
</style>
