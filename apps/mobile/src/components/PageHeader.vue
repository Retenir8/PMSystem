<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string;
    subtitle?: string;
    showBack?: boolean;
  }>(),
  {
    subtitle: "",
    showBack: true,
  }
);

const handleBack = () => {
  uni.navigateBack();
};
</script>

<template>
  <view class="page-header">
    <view class="page-header__side">
      <view v-if="showBack" class="page-header__back" @tap="handleBack">
        <uv-icon name="arrow-left" size="18" color="#123B36" />
      </view>
    </view>
    <view class="page-header__body">
      <text class="page-header__title">{{ title }}</text>
      <text v-if="subtitle" class="page-header__subtitle">{{ subtitle }}</text>
    </view>
    <view class="page-header__side" />
  </view>
</template>

<style scoped lang="scss">
.page-header {
  display: grid;
  grid-template-columns: 72rpx minmax(0, 1fr) 72rpx;
  align-items: center;
  gap: 18rpx;
  margin-bottom: 26rpx;
  padding-top: calc(env(safe-area-inset-top) + 4rpx);
}

.page-header__side {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 72rpx;
  min-height: 72rpx;
}

.page-header__back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72rpx;
  height: 72rpx;
  border-radius: 50%;
  border: 1rpx solid rgba(8, 127, 111, 0.24);
  background: rgba(8, 127, 111, 0.1);
}

.page-header__body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
  text-align: center;
}

.page-header__title {
  color: var(--pm-text);
  font-size: 34rpx;
  font-weight: 700;
}

.page-header__subtitle {
  color: var(--pm-text-soft);
  font-size: 22rpx;
}
</style>
