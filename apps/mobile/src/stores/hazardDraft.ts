import { defineStore } from "pinia";
import { ref } from "vue";
import { hazardService } from "@/services/hazardService";
import { locationService } from "@/services/locationService";
import { uploadService } from "@/services/uploadService";
import { visionInferenceService } from "@/services/visionInferenceService";
import type { EdgeInferenceCapability, EdgeInferenceResult, HazardDraft } from "@/types/domain";

export const useHazardDraftStore = defineStore("hazardDraft", () => {
  const draft = ref<HazardDraft>(hazardService.createDraft());
  const loading = ref(false);
  const submitting = ref(false);
  const inferring = ref(false);
  const error = ref("");
  const inferenceError = ref("");
  const inferenceCapability = ref<EdgeInferenceCapability | null>(null);

  const formatInferenceFailure = (result: EdgeInferenceResult) => {
    const details = result.error?.split("\n")[0]?.trim();
    return details && details !== result.message ? `${result.message}：${details}` : result.message;
  };

  const reset = () => {
    draft.value = hazardService.createDraft();
    error.value = "";
    inferenceError.value = "";
  };

  const prepareEdgeInference = async () => {
    inferenceCapability.value = await visionInferenceService.getCapability();
    if (inferenceCapability.value.supported) {
      inferenceCapability.value = await visionInferenceService.warmup();
    }
  };

  const hydrateLocation = async () => {
    loading.value = true;
    error.value = "";

    try {
      const location = await locationService.getCurrentLocation();
      const nearestTower = await locationService.getNearestTower();
      draft.value = {
        ...draft.value,
        location: nearestTower
          ? {
              ...location,
              nearestTowerCode: nearestTower.code,
            }
          : location,
        matchedTower: nearestTower,
      };
    } catch (err) {
      error.value = err instanceof Error ? err.message : "定位失败，请检查权限或稍后重试。";
    } finally {
      loading.value = false;
    }
  };

  const analyzeLeadImage = async () => {
    inferenceError.value = "";

    if (draft.value.images.length === 0) {
      draft.value = {
        ...draft.value,
        edgeInference: null,
      };
      return null;
    }

    inferring.value = true;

    try {
      inferenceCapability.value = await visionInferenceService.getCapability();
      const result = await visionInferenceService.analyzeUploadAsset(draft.value.images[0]);
      draft.value = {
        ...draft.value,
        edgeInference: result,
      };

      if (result.status === "failed") {
        inferenceError.value = formatInferenceFailure(result);
      }

      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : "端侧视觉模型推理失败，请稍后重试。";
      console.error("[hazard-draft:analyzeLeadImage]", err);
      inferenceError.value = message;
      draft.value = {
        ...draft.value,
        edgeInference: null,
      };
      throw err;
    } finally {
      inferring.value = false;
    }
  };

  const appendImages = async () => {
    error.value = "";

    try {
      const localPaths = await uploadService.chooseImages(3);
      if (localPaths.length === 0) {
        return;
      }

      const assets = await uploadService.uploadAssets(localPaths, "hazard");
      draft.value = {
        ...draft.value,
        images: [...draft.value.images, ...assets].slice(0, 6),
      };
      await analyzeLeadImage();
    } catch (err) {
      const message = err instanceof Error ? err.message : "图片选择失败，请稍后重试。";
      console.error("[hazard-draft:appendImages]", err);
      if (draft.value.images.length === 0) {
        error.value = message;
      } else {
        inferenceError.value = message;
      }
    }
  };

  const removeImage = (assetId: string) => {
    const previousLeadId = draft.value.images[0]?.id ?? null;
    const nextImages = draft.value.images.filter((item) => item.id !== assetId);

    draft.value = {
      ...draft.value,
      images: nextImages,
      edgeInference: nextImages.length === 0 ? null : draft.value.edgeInference,
    };

    if (nextImages.length === 0) {
      inferenceError.value = "";
      return;
    }

    if (previousLeadId !== nextImages[0]?.id) {
      void analyzeLeadImage();
    }
  };

  const submit = async () => {
    submitting.value = true;
    error.value = "";

    try {
      const result = await hazardService.submitHazardReport(draft.value);
      reset();
      return result;
    } catch (err) {
      error.value = err instanceof Error ? err.message : "隐患上报失败";
      throw err;
    } finally {
      submitting.value = false;
    }
  };

  return {
    draft,
    loading,
    submitting,
    inferring,
    error,
    inferenceError,
    inferenceCapability,
    reset,
    prepareEdgeInference,
    hydrateLocation,
    analyzeLeadImage,
    appendImages,
    removeImage,
    submit,
  };
});
