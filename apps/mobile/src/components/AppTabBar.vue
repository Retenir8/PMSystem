<script setup lang="ts">
const emit = defineEmits<{
  (event: "update:modelValue", value: "home" | "tasks" | "profile"): void;
}>();

defineProps<{
  modelValue: "home" | "tasks" | "profile";
}>();

const tabs = [
  { key: "home", label: "工作台", icon: "home" },
  { key: "tasks", label: "工单中心", icon: "list" },
  { key: "profile", label: "我的", icon: "account" },
] as const;
</script>

<template>
  <view class="tabbar-wrap">
    <view class="tabbar">
      <view
        v-for="tab in tabs"
        :key="tab.key"
        class="tabbar__item"
        :class="{ 'tabbar__item--active': modelValue === tab.key }"
        @tap="emit('update:modelValue', tab.key)"
      >
        <uv-icon :name="tab.icon" size="18" :color="modelValue === tab.key ? '#087F6F' : 'rgba(18,59,54,0.52)'" />
        <text>{{ tab.label }}</text>
        <view class="tabbar__dot" />
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.tabbar-wrap {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 40;
  padding: 0 24rpx calc(24rpx + env(safe-area-inset-bottom));
}

.tabbar {
  display: flex;
  gap: 10rpx;
  padding: 12rpx;
  border: 1rpx solid rgba(8, 127, 111, 0.26);
  border-radius: 999rpx;
  background: rgba(226, 244, 238, 0.9);
  backdrop-filter: blur(24rpx);
  box-shadow: 0 18rpx 44rpx rgba(8, 127, 111, 0.14);
}

.tabbar__item {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: 8rpx;
  min-height: 96rpx;
  padding: 14rpx 0 10rpx;
  justify-content: center;
  color: rgba(18, 59, 54, 0.52);
  font-size: 22rpx;
  border-radius: 999rpx;
  background: transparent;
}

.tabbar__item--active {
  color: #063d36;
  background: linear-gradient(180deg, rgba(8, 127, 111, 0.22), rgba(8, 127, 111, 0.1));
}

.tabbar__dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background: transparent;
}

.tabbar__item--active .tabbar__dot {
  background: #087f6f;
  box-shadow: 0 0 18rpx rgba(8, 127, 111, 0.72);
}
</style>
