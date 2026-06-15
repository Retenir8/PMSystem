<script setup lang="ts">
import GlassPanel from "@/components/GlassPanel.vue";

withDefaults(
  defineProps<{
    title: string;
    subtitle: string;
    headline: string;
    badge?: string;
    helper?: string;
    tone?: "neutral" | "green" | "red";
    icon?: string;
  }>(),
  {
    badge: "",
    helper: "",
    tone: "green",
    icon: "warning",
  }
);
</script>

<template>
  <GlassPanel :tone="tone" padding="lg">
    <view class="hero" :class="`hero--${tone}`">
      <view class="hero__head">
        <view class="hero__icon pulse-danger" :class="{ 'pulse-green': tone === 'green' }">
          <uv-icon :name="icon" size="20" color="#ffffff" />
        </view>
        <text v-if="badge" class="hero__badge">{{ badge }}</text>
      </view>
      <text class="hero__subtitle">{{ subtitle }}</text>
      <text class="hero__headline">{{ headline }}</text>
      <text class="hero__title">{{ title }}</text>
      <text v-if="helper" class="hero__helper">{{ helper }}</text>
      <slot />
    </view>
  </GlassPanel>
</template>

<style scoped lang="scss">
.hero {
  position: relative;
  display: flex;
  min-height: 300rpx;
  flex-direction: column;
  gap: 16rpx;
}

.hero::before {
  position: absolute;
  inset: -32rpx -32rpx auto auto;
  width: 320rpx;
  height: 320rpx;
  border-radius: 50%;
  filter: blur(20rpx);
  opacity: 0.34;
  content: "";
}

.hero--green::before {
  background: radial-gradient(circle, rgba(8, 127, 111, 0.36), transparent 60%);
}

.hero--red::before {
  background: radial-gradient(circle, rgba(185, 28, 28, 0.38), transparent 60%);
}

.hero__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.hero__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 68rpx;
  height: 68rpx;
  border-radius: 50%;
  background: rgba(8, 127, 111, 0.18);
}

.hero__badge {
  padding: 8rpx 18rpx;
  border-radius: 999rpx;
  border: 1rpx solid rgba(8, 127, 111, 0.26);
  color: var(--pm-text);
  font-size: 22rpx;
  background: rgba(8, 127, 111, 0.12);
}

.hero__subtitle {
  color: var(--pm-text-soft);
  font-size: 22rpx;
  letter-spacing: 3rpx;
  text-transform: uppercase;
}

.hero__headline {
  color: var(--pm-text);
  font-size: 60rpx;
  font-weight: 700;
  line-height: 1.02;
}

.hero__title {
  color: var(--pm-text-muted);
  font-size: 26rpx;
  line-height: 1.5;
}

.hero__helper {
  color: var(--pm-text);
  font-size: 22rpx;
  line-height: 1.6;
}
</style>
