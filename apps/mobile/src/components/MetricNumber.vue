<script setup lang="ts">
import { computed, toRef } from "vue";
import { useAnimatedNumber } from "@/composables/useAnimatedNumber";

const props = withDefaults(
  defineProps<{
    value: number;
    suffix?: string;
    tone?: "neutral" | "green" | "red";
    precision?: number;
  }>(),
  {
    suffix: "",
    tone: "neutral",
    precision: 0,
  }
);

const animated = useAnimatedNumber(toRef(props, "value"));
const displayValue = computed(() => {
  if (props.precision > 0) {
    return animated.value.toFixed(props.precision);
  }

  return Math.round(animated.value).toString();
});
</script>

<template>
  <view class="metric-number" :class="`metric-number--${tone}`">
    <text class="metric-number__value">{{ displayValue }}</text>
    <text v-if="suffix" class="metric-number__suffix">{{ suffix }}</text>
  </view>
</template>

<style scoped lang="scss">
.metric-number {
  display: flex;
  align-items: flex-end;
  gap: 10rpx;
}

.metric-number__value {
  color: var(--pm-text);
  font-size: 58rpx;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 1rpx;
}

.metric-number__suffix {
  padding-bottom: 6rpx;
  color: var(--pm-text-soft);
  font-size: 22rpx;
}

.metric-number--green .metric-number__value {
  color: var(--pm-green);
}

.metric-number--red .metric-number__value {
  color: var(--pm-red);
}
</style>
