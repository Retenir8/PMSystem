import { appConfig } from "@/config/env";
import { apiClient } from "@/services/apiClient";
import { mockRuntime } from "@/services/mockRuntime";
import { workerService } from "@/services/workerService";
import type { BackendHazardUploadResponse } from "@/types/backend";
import type { HazardDraft, HazardReportSubmission } from "@/types/domain";

const createEmptyDraft = (): HazardDraft => ({
  images: [],
  annotationNotes: "",
  location: null,
  matchedTower: null,
  description: "",
  voiceNotePending: true,
  voicePlaceholderText: "语音速记将在后续联调中接入，当前可先填写现场大白话描述。",
  edgeInference: null,
});

export const hazardService = {
  createDraft() {
    return appConfig.MOCK_ENABLED ? mockRuntime.createEmptyDraft() : createEmptyDraft();
  },

  async submitHazardReport(draft: HazardDraft): Promise<HazardReportSubmission> {
    if (appConfig.MOCK_ENABLED) {
      const result = await mockRuntime.submitHazardReport(draft);
      return {
        hazardId: result.reportId,
        imageUrl: draft.images[0]?.url ?? "",
        message: "已提交至 mock 预分析队列。",
      };
    }

    if (!draft.images.length) {
      throw new Error("请先上传至少一张隐患图片。");
    }

    if (!draft.location || !draft.matchedTower) {
      throw new Error("请先完成定位并匹配附近塔台。");
    }

    const worker = await workerService.getCurrentWorkerProfile();
    const leadImage = draft.images[0];
    const imagePath = leadImage.localPath ?? leadImage.url;
    if (!imagePath || imagePath.trim().length === 0) {
      throw new Error("隐患主图缺少可上传的本地路径。");
    }

    const result = await apiClient.upload<BackendHazardUploadResponse>({
      path: "/hazards/upload",
      filePath: imagePath,
      fileFieldName: "image",
      formData: {
        tower_id: draft.matchedTower.id,
        lat: draft.location.latitude,
        lng: draft.location.longitude,
        description: draft.description,
        reported_by_worker_id: worker.id,
        raw_edge_result: JSON.stringify(
          (() => {
            const edgeInference = draft.edgeInference;
            const topPrediction = edgeInference?.topPrediction;

            return {
              annotationNotes: draft.annotationNotes,
              voiceNotePending: draft.voiceNotePending,
              extraImageCount: Math.max(draft.images.length - 1, 0),
              clientSource: "mobile_uni_app",
              coordinateSystem: "gcj02",
              visual_label: topPrediction?.labelId,
              visual_label_display: topPrediction?.labelDisplay,
              // Kept for current backend compatibility. The deployed ONNX model is a
              // 5-class scene classifier, so this value is the top visual class label.
              hazard_type: topPrediction?.labelId,
              confidence_score: topPrediction?.score,
              conf: topPrediction?.score,
              title: edgeInference?.title,
              model_inference: edgeInference
                ? {
                    status: edgeInference.status,
                    runtime: edgeInference.runtime,
                    model_id: edgeInference.modelId,
                    model_format: edgeInference.modelFormat,
                    latency_ms: edgeInference.latencyMs,
                    input_width: edgeInference.inputWidth,
                    input_height: edgeInference.inputHeight,
                    analyzed_at: edgeInference.analyzedAt,
                    top_prediction: topPrediction
                      ? {
                          class_index: topPrediction.classIndex,
                          label_id: topPrediction.labelId,
                          label_display: topPrediction.labelDisplay,
                          score: topPrediction.score,
                          raw_score: topPrediction.rawScore,
                        }
                      : null,
                    predictions: edgeInference.predictions.map((prediction) => ({
                      class_index: prediction.classIndex,
                      label_id: prediction.labelId,
                      label_display: prediction.labelDisplay,
                      score: prediction.score,
                      raw_score: prediction.rawScore,
                    })),
                  }
                : null,
            };
          })()
        ),
      },
    });

    return {
      hazardId: result.hazard_id,
      imageUrl: apiClient.resolveAssetUrl(result.image_url),
      message: result.message,
    };
  },
};
