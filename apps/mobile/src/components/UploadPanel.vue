<script setup lang="ts">
import ActionButton from "@/components/ActionButton.vue";
import GlassPanel from "@/components/GlassPanel.vue";
import type { UploadAsset } from "@/types/domain";

const emit = defineEmits<{
  (event: "add"): void;
  (event: "remove", assetId: string): void;
  (event: "annotate"): void;
}>();

withDefaults(
  defineProps<{
    title: string;
    description?: string;
    assets: UploadAsset[];
    addLabel?: string;
    showAnnotation?: boolean;
  }>(),
  {
    description: "",
    addLabel: "添加图片",
    showAnnotation: false,
  }
);
</script>

<template>
  <GlassPanel padding="md">
    <view class="upload-panel">
      <view class="upload-panel__header">
        <view>
          <text class="upload-panel__title">{{ title }}</text>
          <text v-if="description" class="upload-panel__description">{{ description }}</text>
        </view>
        <button v-if="showAnnotation" class="upload-panel__annotate" @tap="emit('annotate')">标注入口</button>
      </view>
      <scroll-view class="upload-panel__list" scroll-x>
        <view class="upload-panel__row">
          <view v-for="asset in assets" :key="asset.id" class="upload-panel__asset">
            <image class="upload-panel__image" :src="asset.url" mode="aspectFill" />
            <button class="upload-panel__remove" @tap="emit('remove', asset.id)">×</button>
          </view>
          <view class="upload-panel__add">
            <ActionButton :label="addLabel" icon="camera" tone="ghost" @click="emit('add')" />
          </view>
        </view>
      </scroll-view>
    </view>
  </GlassPanel>
</template>

<style scoped lang="scss">
.upload-panel {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.upload-panel__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.upload-panel__title {
  display: block;
  color: var(--pm-text);
  font-size: 28rpx;
  font-weight: 600;
}

.upload-panel__description {
  display: block;
  margin-top: 8rpx;
  color: var(--pm-text-soft);
  font-size: 22rpx;
  line-height: 1.5;
}

.upload-panel__annotate {
  min-width: 140rpx;
  padding: 12rpx 18rpx;
  border-radius: 999rpx;
  color: var(--pm-text);
  font-size: 22rpx;
  background: rgba(8, 127, 111, 0.12);
}

.upload-panel__list {
  white-space: nowrap;
}

.upload-panel__row {
  display: inline-flex;
  gap: 18rpx;
}

.upload-panel__asset,
.upload-panel__add {
  position: relative;
  width: 210rpx;
  height: 210rpx;
}

.upload-panel__image {
  width: 100%;
  height: 100%;
  border-radius: 28rpx;
  border: 1rpx solid rgba(8, 127, 111, 0.24);
}

.upload-panel__remove {
  position: absolute;
  top: 10rpx;
  right: 10rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48rpx;
  height: 48rpx;
  border-radius: 50%;
  color: #ffffff;
  font-size: 30rpx;
  background: rgba(185, 28, 28, 0.9);
}

.upload-panel__add :deep(.action-button) {
  height: 100%;
  border-radius: 28rpx;
}
</style>
