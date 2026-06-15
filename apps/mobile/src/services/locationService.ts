import { appConfig } from "@/config/env";
import { apiClient } from "@/services/apiClient";
import { mapTowerResponseToNearbyTower } from "@/services/backendMappers";
import { mockRuntime } from "@/services/mockRuntime";
import { workerService } from "@/services/workerService";
import type { BackendTowerResponse } from "@/types/backend";
import type { LocationSnapshot } from "@/types/domain";

let towerCache: BackendTowerResponse[] | null = null;

const getDeviceLocation = () =>
  new Promise<UniNamespace.GetLocationSuccess>((resolve, reject) => {
    uni.getLocation({
      type: "gcj02",
      isHighAccuracy: true,
      success: (result) => {
        resolve(result);
      },
      fail: (error) => {
        reject(error);
      },
    });
  });

const buildAddressLabel = (result: UniNamespace.GetLocationSuccess) => {
  const extended = result as UniNamespace.GetLocationSuccess & {
    address?: string;
    addresses?: string;
  };

  return (
    (typeof extended.address === "string" && extended.address.trim().length > 0 ? extended.address : "") ||
    (typeof extended.addresses === "string" && extended.addresses.trim().length > 0 ? extended.addresses : "") ||
    `当前坐标 ${result.latitude.toFixed(4)}, ${result.longitude.toFixed(4)}`
  );
};

const loadTowers = async () => {
  if (towerCache) {
    return towerCache;
  }

  towerCache = await apiClient.request<BackendTowerResponse[]>({
    path: "/towers",
    query: {
      limit: 200,
    },
  });

  return towerCache;
};

const buildLocationSnapshot = (
  latitude: number,
  longitude: number,
  accuracyText: string,
  address: string,
  nearestTowerCode = "待匹配"
): LocationSnapshot => ({
  latitude,
  longitude,
  address,
  nearestTowerCode,
  accuracyText,
  updatedAt: new Date().toISOString(),
});

const getFallbackWorkerLocation = async () => {
  const worker = await workerService.getCurrentWorkerProfile();
  if (worker.latitude === null || worker.longitude === null) {
    return null;
  }

  return buildLocationSnapshot(
    worker.latitude,
    worker.longitude,
    "使用最近一次工人定位",
    `最近一次定位坐标 ${worker.latitude.toFixed(4)}, ${worker.longitude.toFixed(4)}`
  );
};

const sortNearbyTowers = async (origin: { latitude: number; longitude: number }) => {
  const towers = await loadTowers();
  return towers
    .filter((tower) => tower.latitude !== null && tower.longitude !== null)
    .map((tower) => mapTowerResponseToNearbyTower(tower, origin))
    .sort((left, right) => left.distanceKm - right.distanceKm);
};

export const locationService = {
  async getCurrentLocation() {
    if (appConfig.MOCK_ENABLED) {
      return mockRuntime.getCurrentLocation();
    }

    try {
      const result = await getDeviceLocation();
      const accuracy = "accuracy" in result && typeof result.accuracy === "number" ? result.accuracy : undefined;

      await workerService.syncCurrentWorkerLocation({
        latitude: result.latitude,
        longitude: result.longitude,
        accuracyMeters: accuracy,
      });

      return buildLocationSnapshot(
        result.latitude,
        result.longitude,
        accuracy ? `GPS ±${Math.round(accuracy)}m` : "GPS 已同步",
        buildAddressLabel(result)
      );
    } catch {
      const fallback = await getFallbackWorkerLocation();
      if (fallback) {
        return fallback;
      }

      throw new Error("定位失败，请检查系统定位权限或稍后重试。");
    }
  },

  async getNearbyTowers() {
    if (appConfig.MOCK_ENABLED) {
      return mockRuntime.getNearbyTowers();
    }

    const location = await this.getCurrentLocation();
    const towers = await sortNearbyTowers({
      latitude: location.latitude,
      longitude: location.longitude,
    });

    return towers.slice(0, 20);
  },

  async getNearestTower() {
    if (appConfig.MOCK_ENABLED) {
      return mockRuntime.getNearestTower();
    }

    const towers = await this.getNearbyTowers();
    return towers[0] ?? null;
  },

  clearCache() {
    towerCache = null;
  },
};
