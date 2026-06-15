import { appConfig } from "@/config/env";

export interface HazardVisionLabel {
  id: string;
  displayName: string;
}

export const hazardVisionConfig = {
  enabled: appConfig.EDGE_INFERENCE_ENABLED,
  runtime: "onnxruntime-android",
  modelFormat: "onnx",
  modelId: "powerline-scene-classifier-mobilenet-v3-small",
  modelAssetPath: "models/my_mobilenet_v3_small.onnx",
  externalDataAssetPath: "models/my_mobilenet_v3_small.onnx.data",
  preferredInputWidth: 224,
  preferredInputHeight: 224,
  inputLayout: "NCHW" as const,
  colorMode: "RGB" as const,
  applySoftmax: true,
  scoreThreshold: 0.12,
  topK: 3,
  mean: [0.485, 0.456, 0.406] as const,
  std: [0.229, 0.224, 0.225] as const,
  // Class order comes from torchvision.datasets.ImageFolder in edge_computing_model/mobilenet/main.py.
  // ImageFolder sorts dataset subdirectories alphabetically.
  labels: [
    {
      id: "channel_risk",
      displayName: "通道风险",
    },
    {
      id: "fire",
      displayName: "山火/烟火",
    },
    {
      id: "ice_covered",
      displayName: "覆冰",
    },
    {
      id: "normal",
      displayName: "正常巡检画面",
    },
    {
      id: "substation_equipment",
      displayName: "变电设备",
    },
  ] as HazardVisionLabel[],
} as const;
