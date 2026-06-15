import { hazardVisionConfig } from "@/config/vision";
import type {
  EdgeInferenceCapability,
  EdgeInferencePrediction,
  EdgeInferenceResult,
  UploadAsset,
} from "@/types/domain";

const demoFireConfidence = 0.986;
const demoLatencyMs = 18.6;

const nowIso = () => new Date().toISOString();

const labelIndexById = new Map(hazardVisionConfig.labels.map((label, index) => [label.id, index]));

const findLabelDisplay = (labelId: string) =>
  hazardVisionConfig.labels.find((label) => label.id === labelId)?.displayName ?? labelId;

const buildDemoCapability = (): EdgeInferenceCapability => ({
  supported: true,
  status: "ready",
  platform: "app-android",
  runtime: hazardVisionConfig.runtime,
  modelFormat: hazardVisionConfig.modelFormat,
  supportsSingleImage: true,
  supportsRealtime: false,
  message: "演示模式：已跳过 UTS/Kotlin 插件，上传图片后模拟端侧 fire 高置信度推理结果。",
});

const buildPrediction = (labelId: string, score: number): EdgeInferencePrediction => ({
  classIndex: labelIndexById.get(labelId) ?? -1,
  labelId,
  labelDisplay: findLabelDisplay(labelId),
  score,
  rawScore: score,
});

const buildDemoFireResult = (asset: UploadAsset): EdgeInferenceResult => {
  const firePrediction = buildPrediction("fire", demoFireConfidence);
  const predictions = [
    firePrediction,
    buildPrediction("channel_risk", 0.009),
    buildPrediction("normal", 0.005),
  ];

  return {
    supported: true,
    status: "succeeded",
    platform: "app-android",
    runtime: hazardVisionConfig.runtime,
    modelId: `${hazardVisionConfig.modelId}-demo-fire`,
    modelFormat: hazardVisionConfig.modelFormat,
    imageAssetId: asset.id,
    title: `${firePrediction.labelDisplay}待复核`,
    latencyMs: demoLatencyMs,
    topPrediction: firePrediction,
    predictions,
    inputWidth: hazardVisionConfig.preferredInputWidth,
    inputHeight: hazardVisionConfig.preferredInputHeight,
    analyzedAt: nowIso(),
    message: "演示模式已模拟端侧视觉模型输出：fire 高置信度命中。",
  };
};

export const visionInferenceService = {
  async getCapability(): Promise<EdgeInferenceCapability> {
    return buildDemoCapability();
  },

  async warmup(): Promise<EdgeInferenceCapability> {
    return buildDemoCapability();
  },

  async analyzeUploadAsset(asset: UploadAsset): Promise<EdgeInferenceResult> {
    return buildDemoFireResult(asset);
  },

  clearCache() {
    // Demo inference has no native cache to clear.
  },
};
