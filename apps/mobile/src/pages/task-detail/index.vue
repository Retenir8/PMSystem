<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import { computed, ref } from "vue";
import ActionButton from "@/components/ActionButton.vue";
import AISuggestionCard from "@/components/AISuggestionCard.vue";
import GlassPanel from "@/components/GlassPanel.vue";
import PageHeader from "@/components/PageHeader.vue";
import StatusHeroCard from "@/components/StatusHeroCard.vue";
import UploadPanel from "@/components/UploadPanel.vue";
import { socketService } from "@/services/socketService";
import { uploadService } from "@/services/uploadService";
import { useTasksStore } from "@/stores/tasks";
import type { ActionFeedback, ActionType, DispatchTask, UploadAsset } from "@/types/domain";
import { formatActionType, formatDistance, formatLevelLabel, formatLevelSubtitle } from "@/utils/format";

const tasksStore = useTasksStore();
const task = ref<DispatchTask | null>(null);
const loading = ref(true);
const error = ref("");
const selectedAction = ref<ActionType>("cleared");
const remark = ref("");
const assistanceRequested = ref(false);
const afterImages = ref<UploadAsset[]>([]);

const heroBadge = computed(() => (task.value ? `${formatLevelLabel(task.value.level)} · ${task.value.hazardTag}` : ""));

const loadTask = async (taskId: string) => {
  loading.value = true;
  error.value = "";

  try {
    const detail = await tasksStore.findTask(taskId);
    if (!detail) {
      error.value = "未找到对应工单";
      return;
    }

    task.value = detail;
    selectedAction.value = detail.actionOptions[0] ?? "cleared";
  } catch (err) {
    error.value = err instanceof Error ? err.message : "加载工单详情失败";
  } finally {
    loading.value = false;
  }
};

const addAfterImages = async () => {
  const localPaths = await uploadService.chooseImages(2);
  if (localPaths.length === 0) {
    return;
  }

  const assets = await uploadService.uploadAssets(localPaths, "after");
  afterImages.value = [...afterImages.value, ...assets].slice(0, 4);
};

const removeAfterImage = (assetId: string) => {
  afterImages.value = afterImages.value.filter((item) => item.id !== assetId);
};

const submitAction = async () => {
  if (!task.value) {
    return;
  }

  if (afterImages.value.length === 0) {
    uni.showToast({
      title: "请先上传处理后照片",
      icon: "none",
    });
    return;
  }

  const payload: ActionFeedback = {
    taskId: task.value.id,
    actionType: selectedAction.value,
    beforeImages: task.value.beforeImages.map((url, index) => ({
      id: `before-${index}`,
      name: `before-${index + 1}.jpg`,
      url,
      kind: "before",
      status: "uploaded",
      uploadedAt: task.value?.issuedAt ?? new Date().toISOString(),
    })),
    afterImages: afterImages.value,
    remark: remark.value,
    assistanceRequested: assistanceRequested.value,
  };

  const updated = await tasksStore.submitAction(payload);
  socketService.pushTaskUpdated(updated);
  task.value = updated;
  uni.showToast({
    title: "闭环资料已提交",
    icon: "success",
  });
  setTimeout(() => {
    uni.navigateBack();
  }, 600);
};

const goBack = () => {
  uni.navigateBack();
};

onLoad((options) => {
  const taskId = options?.taskId;
  if (typeof taskId === "string" && taskId.length > 0) {
    loadTask(taskId);
    return;
  }

  loading.value = false;
  error.value = "缺少工单编号";
});
</script>

<template>
  <view class="screen">
    <PageHeader title="工单详情" subtitle="查看派单、智能体建议与处置反馈" />

    <view v-if="loading" class="task-detail__loading glass-panel">
      <uv-icon name="reload" size="24" color="#087F6F" />
      <text>正在获取工单详情...</text>
    </view>

    <GlassPanel v-else-if="error" padding="lg" tone="red">
      <view class="task-detail__error">
        <text class="task-detail__error-title">工单加载失败</text>
        <text class="task-detail__error-desc">{{ error }}</text>
      </view>
    </GlassPanel>

    <template v-else-if="task">
      <StatusHeroCard
        tone="red"
        icon="warning"
        :subtitle="formatLevelSubtitle(task.level)"
        :headline="task.title"
        :title="task.summary"
        :badge="heroBadge"
        :helper="task.weatherHint"
      />

      <GlassPanel padding="md">
        <view class="task-detail__image-block">
          <image class="task-detail__image" :src="task.beforeImages[0]" mode="aspectFill" />
          <view class="task-detail__image-tag">隐患原始图 · {{ task.towerCode }}</view>
        </view>
      </GlassPanel>

      <GlassPanel padding="md">
        <view class="task-detail__guide">
          <text class="task-detail__section-title">位置向导</text>
          <text class="task-detail__guide-text">{{ task.locationText }}</text>
          <text class="task-detail__guide-meta">{{ task.guidance }}</text>
          <text class="task-detail__guide-meta">距当前位置约 {{ formatDistance(task.distanceKm) }}</text>
        </view>
      </GlassPanel>

      <AISuggestionCard :suggestion="task.agentSuggestion" />

      <GlassPanel padding="md">
        <view class="task-detail__actions">
          <text class="task-detail__section-title">处置动作</text>
          <view class="task-detail__action-grid">
            <view
              v-for="option in task.actionOptions"
              :key="option"
              class="task-detail__action-pill"
              :class="{ 'task-detail__action-pill--active': selectedAction === option }"
              @tap="selectedAction = option"
            >
              {{ formatActionType(option) }}
            </view>
          </view>
          <view class="task-detail__help-pill" :class="{ 'task-detail__help-pill--active': assistanceRequested }" @tap="assistanceRequested = !assistanceRequested">
            {{ assistanceRequested ? "已请求支援" : "请求支援" }}
          </view>
        </view>
      </GlassPanel>

      <UploadPanel
        title="处理后照片"
        description="上传 After 图用于与派单原图进行对照，防止假检。"
        :assets="afterImages"
        add-label="上传 After 图"
        @add="addAfterImages"
        @remove="removeAfterImage"
      />

      <GlassPanel padding="md">
        <view class="task-detail__remark">
          <text class="task-detail__section-title">处置备注</text>
          <textarea
            v-model="remark"
            class="task-detail__textarea"
            maxlength="200"
            placeholder="补充现场说明，例如：已清除异物并复核导线表面无可见损伤。"
            placeholder-style="color: rgba(18,59,54,0.44);"
          />
        </view>
      </GlassPanel>

      <view class="task-detail__footer">
        <ActionButton label="稍后处理" tone="ghost" @click="goBack" />
        <ActionButton label="提交闭环" icon="arrow-right" tone="primary" @click="submitAction" />
      </view>
    </template>
  </view>
</template>

<style scoped lang="scss">
.task-detail__loading,
.task-detail__error {
  display: flex;
  min-height: 240rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16rpx;
  text-align: center;
}

.task-detail__loading {
  color: var(--pm-text-soft);
}

.task-detail__error-title {
  color: var(--pm-text);
  font-size: 30rpx;
  font-weight: 700;
}

.task-detail__error-desc {
  color: var(--pm-text-soft);
  font-size: 22rpx;
}

.task-detail__image-block {
  position: relative;
}

.task-detail__image {
  width: 100%;
  height: 360rpx;
  border-radius: 30rpx;
}

.task-detail__image-tag {
  position: absolute;
  left: 18rpx;
  bottom: 18rpx;
  padding: 10rpx 16rpx;
  border-radius: 999rpx;
  color: #ffffff;
  font-size: 20rpx;
  background: rgba(6, 8, 15, 0.72);
}

.task-detail__guide,
.task-detail__actions,
.task-detail__remark {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.task-detail__section-title {
  color: var(--pm-text);
  font-size: 28rpx;
  font-weight: 600;
}

.task-detail__guide-text {
  color: var(--pm-text);
  font-size: 24rpx;
  line-height: 1.6;
}

.task-detail__guide-meta {
  color: var(--pm-text-soft);
  font-size: 22rpx;
  line-height: 1.6;
}

.task-detail__action-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.task-detail__action-pill,
.task-detail__help-pill {
  padding: 14rpx 18rpx;
  border-radius: 999rpx;
  color: var(--pm-text-soft);
  font-size: 22rpx;
  background: rgba(8, 127, 111, 0.1);
}

.task-detail__action-pill--active,
.task-detail__help-pill--active {
  color: var(--pm-text);
  background: rgba(8, 127, 111, 0.2);
}

.task-detail__textarea {
  width: 100%;
  min-height: 180rpx;
  padding: 22rpx;
  border-radius: 28rpx;
  color: var(--pm-text);
  font-size: 24rpx;
  line-height: 1.6;
  background: rgba(8, 127, 111, 0.08);
}

.task-detail__footer {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  margin-top: 10rpx;
}
</style>
