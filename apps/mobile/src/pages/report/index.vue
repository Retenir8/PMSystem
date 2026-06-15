<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import { computed, ref } from "vue";
import ActionButton from "@/components/ActionButton.vue";
import GlassPanel from "@/components/GlassPanel.vue";
import PageHeader from "@/components/PageHeader.vue";
import SectionHeader from "@/components/SectionHeader.vue";
import UploadPanel from "@/components/UploadPanel.vue";
import { useHazardDraftStore } from "@/stores/hazardDraft";

const hazardDraftStore = useHazardDraftStore();
const annotationModalVisible = ref(false);

const edgeInferenceSummary = computed(() => hazardDraftStore.draft.edgeInference);

onLoad(() => {
  if (!hazardDraftStore.draft.location) {
    hazardDraftStore.hydrateLocation();
  }

  void hazardDraftStore.prepareEdgeInference();
});

const submitDraft = async () => {
  if (hazardDraftStore.draft.description.trim().length === 0) {
    uni.showToast({
      title: "请先填写现场描述",
      icon: "none",
    });
    return;
  }

  await hazardDraftStore.submit();
  uni.showToast({
    title: "已回传智能体预分析",
    icon: "success",
  });
  setTimeout(() => {
    uni.navigateBack();
  }, 600);
};

const showDraftToast = () => {
  uni.showToast({
    title: "草稿能力后续接入",
    icon: "none",
  });
};

const rerunInference = async () => {
  if (hazardDraftStore.draft.images.length === 0) {
    uni.showToast({
      title: "请先选择隐患图片",
      icon: "none",
    });
    return;
  }

  await hazardDraftStore.analyzeLeadImage();
};
</script>

<template>
  <view class="screen">
    <PageHeader title="隐患速报" subtitle="主动发现新隐患时的数据采集入口" />

    <GlassPanel padding="lg" tone="red">
      <view class="report-page__hero">
        <text class="report-page__hero-title">现场发现异常，先拍照再描述。</text>
        <text class="report-page__hero-desc">图片、GPS、端侧模型预判与文字信息会一起回传后端智能体，触发中控研判与告警流转。</text>
      </view>
    </GlassPanel>

    <UploadPanel
      title="隐患图片"
      description="支持现场拍照或从相册补充，默认对当前首图进行端侧视觉模型推理。"
      :assets="hazardDraftStore.draft.images"
      add-label="继续添加"
      show-annotation
      @add="hazardDraftStore.appendImages"
      @remove="hazardDraftStore.removeImage"
      @annotate="annotationModalVisible = true"
    />

    <SectionHeader title="端侧视觉预判" hint="Android 原生 ONNX 单图推理，不影响后端正式研判" />
    <GlassPanel padding="md">
      <view class="report-page__inference">
        <view v-if="hazardDraftStore.inferring" class="report-page__placeholder">
          <uv-icon name="reload" size="20" color="#087F6F" />
          <text>正在对当前首图执行端侧模型推理...</text>
        </view>

        <view v-else-if="edgeInferenceSummary?.status === 'succeeded'" class="report-page__inference-body">
          <view class="report-page__inference-head">
            <view>
              <text class="report-page__inference-title">{{ edgeInferenceSummary.topPrediction?.labelDisplay ?? "待复核类别" }}</text>
              <text class="report-page__inference-meta">
                置信度 {{ ((edgeInferenceSummary.topPrediction?.score ?? 0) * 100).toFixed(1) }}% ·
                {{ edgeInferenceSummary.latencyMs.toFixed(1) }} ms
              </text>
            </view>
            <view class="report-page__chip">ONNX</view>
          </view>

          <text class="report-page__inference-desc">{{ edgeInferenceSummary.message }}</text>

          <view class="report-page__prediction-list">
            <view
              v-for="prediction in edgeInferenceSummary.predictions"
              :key="`${prediction.labelId}-${prediction.classIndex}`"
              class="report-page__prediction-item"
            >
              <text class="report-page__prediction-name">{{ prediction.labelDisplay }}</text>
              <text class="report-page__prediction-score">{{ (prediction.score * 100).toFixed(1) }}%</text>
            </view>
          </view>
        </view>

        <view v-else-if="edgeInferenceSummary?.status === 'unsupported'" class="report-page__placeholder">
          <uv-icon name="warning" size="20" color="#A95C00" />
          <text>{{ edgeInferenceSummary.message }}</text>
        </view>

        <view v-else-if="hazardDraftStore.inferenceError" class="report-page__placeholder">
          <uv-icon name="close-circle" size="20" color="#B91C1C" />
          <text>{{ hazardDraftStore.inferenceError }}</text>
        </view>

        <view v-else class="report-page__placeholder">
          <uv-icon name="scan" size="20" color="#087F6F" />
          <text>上传首张隐患图后，会自动进行一次端侧视觉预判。</text>
        </view>

        <button class="report-page__ghost-button" @tap="rerunInference">重新分析当前首图</button>
      </view>
    </GlassPanel>

    <SectionHeader title="智能定位" hint="GPS 与附近塔台自动匹配" />
    <GlassPanel padding="md">
      <view class="report-page__location">
        <view v-if="hazardDraftStore.loading" class="report-page__placeholder">
          <uv-icon name="reload" size="20" color="#087F6F" />
          <text>正在获取当前位置...</text>
        </view>
        <view v-else-if="hazardDraftStore.draft.location" class="report-page__location-body">
          <text class="report-page__location-title">{{ hazardDraftStore.draft.location.address }}</text>
          <text class="report-page__location-meta">
            {{ hazardDraftStore.draft.location.nearestTowerCode }} · {{ hazardDraftStore.draft.location.accuracyText }}
          </text>
          <text class="report-page__location-meta">
            自动匹配塔台：{{ hazardDraftStore.draft.matchedTower?.name ?? "待匹配" }}
          </text>
        </view>
        <view v-else class="report-page__placeholder">
          <uv-icon name="map" size="20" color="#A95C00" />
          <text>未获取到位置，请重试或检查定位权限。</text>
        </view>
        <button class="report-page__ghost-button" @tap="hazardDraftStore.hydrateLocation">重新定位</button>
      </view>
    </GlassPanel>

    <SectionHeader title="现场描述" hint="支持大白话录入，语音入口先留占位" />
    <GlassPanel padding="md">
      <view class="report-page__form">
        <textarea
          v-model="hazardDraftStore.draft.description"
          class="report-page__textarea"
          maxlength="300"
          placeholder="比如：这里好像有个鸟巢，风很大感觉快掉到线上了。"
          placeholder-style="color: rgba(18,59,54,0.44);"
        />
        <view class="report-page__form-footer">
          <button class="report-page__ghost-button" @tap="annotationModalVisible = true">语音入口占位</button>
          <text class="report-page__voice-note">{{ hazardDraftStore.draft.voicePlaceholderText }}</text>
        </view>
      </view>
    </GlassPanel>

    <GlassPanel v-if="hazardDraftStore.error" padding="md" tone="red">
      <text class="report-page__error">{{ hazardDraftStore.error }}</text>
    </GlassPanel>

    <view class="report-page__actions">
      <ActionButton label="暂存草稿" tone="ghost" @click="showDraftToast" />
      <ActionButton
        label="提交到智能体预分析"
        icon="arrow-right"
        tone="primary"
        :disabled="hazardDraftStore.submitting"
        @click="submitDraft"
      />
    </view>

    <view v-if="annotationModalVisible" class="report-page__overlay">
      <GlassPanel padding="lg">
        <view class="report-page__modal">
          <text class="report-page__modal-title">图片标注编辑器已预留</text>
          <text class="report-page__modal-desc">
            当前阶段先保留“标注入口 + 数据结构”，后续会接入画圈、框选、撤销和导出能力。
          </text>
          <ActionButton label="知道了" @click="annotationModalVisible = false" />
        </view>
      </GlassPanel>
    </view>
  </view>
</template>

<style scoped lang="scss">
.report-page__hero {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.report-page__hero-title {
  color: var(--pm-text);
  font-size: 38rpx;
  font-weight: 700;
}

.report-page__hero-desc {
  color: var(--pm-text-muted);
  font-size: 24rpx;
  line-height: 1.6;
}

.report-page__inference,
.report-page__location,
.report-page__form {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.report-page__inference-body,
.report-page__location-body {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.report-page__inference-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.report-page__inference-title,
.report-page__location-title {
  color: var(--pm-text);
  font-size: 28rpx;
  font-weight: 600;
}

.report-page__inference-meta,
.report-page__location-meta,
.report-page__voice-note,
.report-page__placeholder,
.report-page__inference-desc {
  color: var(--pm-text-soft);
  font-size: 22rpx;
  line-height: 1.6;
}

.report-page__chip {
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  color: #087f6f;
  font-size: 20rpx;
  font-weight: 700;
  background: rgba(8, 127, 111, 0.14);
}

.report-page__prediction-list {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.report-page__prediction-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 16rpx 18rpx;
  border-radius: 24rpx;
  background: rgba(8, 127, 111, 0.08);
}

.report-page__prediction-name,
.report-page__prediction-score {
  color: var(--pm-text);
  font-size: 22rpx;
}

.report-page__placeholder {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.report-page__textarea {
  width: 100%;
  min-height: 220rpx;
  padding: 22rpx;
  border-radius: 28rpx;
  color: var(--pm-text);
  font-size: 24rpx;
  line-height: 1.7;
  background: rgba(8, 127, 111, 0.08);
}

.report-page__form-footer {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.report-page__ghost-button {
  align-self: flex-start;
  padding: 12rpx 18rpx;
  border-radius: 999rpx;
  color: var(--pm-text);
  font-size: 22rpx;
  background: rgba(8, 127, 111, 0.12);
}

.report-page__error {
  color: var(--pm-text);
  font-size: 22rpx;
  line-height: 1.6;
}

.report-page__actions {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  margin-top: 12rpx;
}

.report-page__overlay {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40rpx;
  background: rgba(6, 35, 31, 0.48);
}

.report-page__modal {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.report-page__modal-title {
  color: var(--pm-text);
  font-size: 30rpx;
  font-weight: 700;
}

.report-page__modal-desc {
  color: var(--pm-text-soft);
  font-size: 22rpx;
  line-height: 1.6;
}
</style>
