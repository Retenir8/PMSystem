<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
  defineProps<{
    tone?: "neutral" | "green" | "red";
    padding?: "sm" | "md" | "lg";
  }>(),
  {
    tone: "neutral",
    padding: "md",
  }
);

const toneClass = computed(() => `panel--${props.tone}`);
const paddingClass = computed(() => `panel--${props.padding}`);
</script>

<template>
  <view class="glass-panel panel" :class="[toneClass, paddingClass]">
    <slot />
  </view>
</template>

<style scoped lang="scss">
.panel {
  position: relative;
  overflow: hidden;
}

.panel::after {
  position: absolute;
  inset: 0;
  background: linear-gradient(140deg, rgba(255, 255, 255, 0.2), rgba(8, 127, 111, 0.04) 42%, transparent 68%);
  pointer-events: none;
  content: "";
}

.panel--green {
  box-shadow: var(--pm-shadow-green);
}

.panel--red {
  box-shadow: var(--pm-shadow-red);
}

.panel--sm {
  padding: 20rpx;
}

.panel--md {
  padding: 24rpx;
}

.panel--lg {
  padding: 32rpx;
}
</style>
