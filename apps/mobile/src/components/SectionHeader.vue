<script setup lang="ts">
defineProps<{
  title: string;
  hint?: string;
  actionText?: string;
}>();
</script>

<template>
  <view class="section-title">
    <view>
      <view class="section-title__label">{{ title }}</view>
      <view v-if="hint" class="section-title__hint">{{ hint }}</view>
    </view>
    <view v-if="actionText" class="section-title__hint">{{ actionText }}</view>
  </view>
</template>
