import { appConfig } from "@/config/env";
import { mockRuntime } from "@/services/mockRuntime";
import type { UploadKind } from "@/types/domain";

const chooseImages = (count = 1) =>
  new Promise<string[]>((resolve, reject) => {
    uni.chooseImage({
      count,
      sizeType: ["compressed"],
      sourceType: ["album", "camera"],
      success: (result) => {
        const normalized = Array.isArray(result.tempFilePaths)
          ? result.tempFilePaths
          : result.tempFilePaths
            ? [result.tempFilePaths]
            : [];

        resolve(normalized);
      },
      fail: (error) => {
        const errMsg = typeof error?.errMsg === "string" ? error.errMsg : "";
        if (errMsg.includes("cancel")) {
          resolve([]);
          return;
        }

        reject(error);
      },
    });
  });

export const uploadService = {
  chooseImages,

  async uploadAssets(localPaths: string[], kind: UploadKind) {
    if (appConfig.MOCK_ENABLED) {
      return mockRuntime.registerUploadedAssets(localPaths, kind);
    }

    const now = new Date().toISOString();

    return localPaths.map((path, index) => ({
      id: `${kind}-${Date.now()}-${index}`,
      name: path.split(/[\\/]/).pop() || `${kind}-${index + 1}.jpg`,
      url: path,
      localPath: path,
      kind,
      status: "queued" as const,
      uploadedAt: now,
    }));
  },
};
