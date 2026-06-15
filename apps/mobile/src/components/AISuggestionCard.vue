<script setup lang="ts">
import { computed } from "vue";
import GlassPanel from "@/components/GlassPanel.vue";
import { useTypewriter } from "@/composables/useTypewriter";
import type { AgentSuggestion } from "@/types/domain";

const props = defineProps<{
  suggestion: AgentSuggestion;
}>();

const fullText = computed(
  () =>
    [
      `智能助手提示：${props.suggestion.summary}`,
      `风险原因：${props.suggestion.riskReason}`,
      `建议携带：${props.suggestion.recommendedEquipment.join(" / ")}`,
      `处置提醒：${props.suggestion.precautions.join("；")}`,
    ].join("\n")
);

const typedText = useTypewriter(fullText, 16);
</script>

<template>
  <GlassPanel padding="lg">
    <view class="ai-card">
      <view class="ai-card__head">
        <uv-icon name="chat" size="18" color="#087F6F" />
        <text class="ai-card__title">智能体处置建议</text>
      </view>
      <text class="ai-card__body">{{ typedText }}</text>
    </view>
  </GlassPanel>
</template>

<style scoped lang="scss">
.ai-card {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.ai-card__head {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.ai-card__title {
  color: var(--pm-text);
  font-size: 28rpx;
  font-weight: 600;
}

.ai-card__body {
  color: var(--pm-text-muted);
  font-size: 24rpx;
  line-height: 1.7;
  white-space: pre-line;
}
</style>
