<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import { ref } from "vue";
import ActionButton from "@/components/ActionButton.vue";
import GlassPanel from "@/components/GlassPanel.vue";
import PageHeader from "@/components/PageHeader.vue";
import { knowledgeService } from "@/services/knowledgeService";
import type { KnowledgeSearchResponse } from "@/types/domain";

const query = ref("");
const loading = ref(false);
const error = ref("");
const result = ref<KnowledgeSearchResponse | null>(null);

const search = async (keyword = query.value) => {
  loading.value = true;
  error.value = "";

  try {
    result.value = await knowledgeService.search(keyword);
  } catch (err) {
    error.value = err instanceof Error ? err.message : "知识库检索失败";
  } finally {
    loading.value = false;
  }
};

onLoad(() => {
  search("");
});
</script>

<template>
  <view class="screen">
    <PageHeader title="知识库检索" subtitle="结合智能体搜索类似设备维修手册与处置建议" />

    <GlassPanel padding="md">
      <view class="knowledge-page__search">
        <input
          v-model="query"
          class="knowledge-page__input"
          placeholder="输入设备、隐患或动作，例如：鸟巢清理"
          placeholder-class="knowledge-page__placeholder"
          confirm-type="search"
          @confirm="search()"
        />
        <ActionButton label="检索" icon="search" :full="false" @click="search()" />
      </view>
    </GlassPanel>

    <GlassPanel v-if="loading" padding="lg">
      <view class="knowledge-page__loading">
        <uv-icon name="reload" size="24" color="#087F6F" />
        <text>正在检索类似案例与维修手册...</text>
      </view>
    </GlassPanel>

    <GlassPanel v-else-if="error" padding="lg" tone="red">
      <view class="knowledge-page__loading">
        <text>{{ error }}</text>
      </view>
    </GlassPanel>

    <template v-else-if="result">
      <GlassPanel padding="lg">
        <view class="knowledge-page__answer">
          <text class="knowledge-page__answer-title">智能体摘要答复</text>
          <text class="knowledge-page__answer-body">{{ result.answer }}</text>
        </view>
      </GlassPanel>

      <GlassPanel padding="md">
        <view class="knowledge-page__recent">
          <text class="knowledge-page__section-title">最近检索</text>
          <view class="knowledge-page__chip-row">
            <button
              v-for="item in result.recentQueries"
              :key="item"
              class="knowledge-page__chip"
              @tap="
                query = item;
                search(item);
              "
            >
              {{ item }}
            </button>
          </view>
        </view>
      </GlassPanel>

      <view class="knowledge-page__list">
        <GlassPanel v-for="reference in result.references" :key="reference.id" padding="md">
          <view class="knowledge-page__reference">
            <text class="knowledge-page__reference-title">{{ reference.title }}</text>
            <text class="knowledge-page__reference-summary">{{ reference.summary }}</text>
            <view class="knowledge-page__chip-row">
              <view v-for="tag in reference.tags" :key="tag" class="knowledge-page__tag">{{ tag }}</view>
            </view>
          </view>
        </GlassPanel>
      </view>
    </template>
  </view>
</template>

<style scoped lang="scss">
.knowledge-page__search {
  display: flex;
  gap: 14rpx;
  align-items: center;
}

.knowledge-page__input {
  flex: 1;
  height: 88rpx;
  padding: 0 22rpx;
  border-radius: 999rpx;
  color: var(--pm-text);
  font-size: 24rpx;
  background: rgba(8, 127, 111, 0.08);
}

.knowledge-page__placeholder {
  color: rgba(18, 59, 54, 0.44);
}

.knowledge-page__loading,
.knowledge-page__answer,
.knowledge-page__recent,
.knowledge-page__reference {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.knowledge-page__loading {
  min-height: 180rpx;
  align-items: center;
  justify-content: center;
  color: var(--pm-text-soft);
  text-align: center;
}

.knowledge-page__answer-title,
.knowledge-page__section-title,
.knowledge-page__reference-title {
  color: var(--pm-text);
  font-size: 28rpx;
  font-weight: 700;
}

.knowledge-page__answer-body,
.knowledge-page__reference-summary {
  color: var(--pm-text-soft);
  font-size: 22rpx;
  line-height: 1.7;
}

.knowledge-page__chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.knowledge-page__chip,
.knowledge-page__tag {
  padding: 12rpx 18rpx;
  border-radius: 999rpx;
  color: var(--pm-text-soft);
  font-size: 22rpx;
  background: rgba(8, 127, 111, 0.1);
}

.knowledge-page__list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}
</style>
