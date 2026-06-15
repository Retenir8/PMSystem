<script setup lang="ts">
const emit = defineEmits<{
  (event: "click"): void;
}>();

withDefaults(
  defineProps<{
    label: string;
    icon?: string;
    tone?: "primary" | "danger" | "ghost";
    disabled?: boolean;
    full?: boolean;
  }>(),
  {
    icon: "",
    tone: "primary",
    disabled: false,
    full: true,
  }
);
</script>

<template>
  <button class="action-button" :class="[`action-button--${tone}`, { 'action-button--full': full, 'action-button--disabled': disabled }]" :disabled="disabled" @tap="emit('click')">
    <uv-icon v-if="icon" :name="icon" size="18" color="currentColor" />
    <text>{{ label }}</text>
  </button>
</template>

<style scoped lang="scss">
.action-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  min-height: 92rpx;
  padding: 0 28rpx;
  border-radius: 999rpx;
  font-size: 28rpx;
  font-weight: 600;
}

.action-button--full {
  width: 100%;
}

.action-button--primary {
  color: #ffffff;
  background: linear-gradient(135deg, #087f6f, #065f54);
  box-shadow: var(--pm-shadow-green);
}

.action-button--danger {
  color: #ffffff;
  background: linear-gradient(135deg, #b91c1c, #8f1515);
  box-shadow: var(--pm-shadow-red);
}

.action-button--ghost {
  color: var(--pm-text);
  border: 1rpx solid rgba(8, 127, 111, 0.28);
  background: rgba(8, 127, 111, 0.12);
}

.action-button--disabled {
  opacity: 0.45;
}
</style>
