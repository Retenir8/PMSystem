<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import { computed, ref } from "vue";
import GlassPanel from "@/components/GlassPanel.vue";
import PageHeader from "@/components/PageHeader.vue";
import { appConfig } from "@/config/env";
import { locationService } from "@/services/locationService";
import type { LocationSnapshot, NearbyTower } from "@/types/domain";
import { formatDistance } from "@/utils/format";

const loading = ref(true);
const error = ref("");
const location = ref<LocationSnapshot | null>(null);
const towers = ref<NearbyTower[]>([]);

const appBaseInfo = uni.getAppBaseInfo() as ReturnType<typeof uni.getAppBaseInfo> & {
  uniPlatform?: string;
};
const uniPlatform = appBaseInfo.uniPlatform ?? "";
const isH5Platform = uniPlatform === "h5";
const isAppPlusPlatform = uniPlatform.startsWith("app");

const mapCenter = computed(() => ({
  latitude: location.value?.latitude ?? 0,
  longitude: location.value?.longitude ?? 0,
}));

const canRenderMap = computed(() => {
  if (!location.value) {
    return false;
  }

  return isH5Platform ? Boolean(appConfig.MAP_AMAP_H5_KEY) : true;
});

const mapEmptyText = computed(() => {
  if (!location.value) {
    return "等待定位结果以渲染地图";
  }

  if (isH5Platform && !appConfig.MAP_AMAP_H5_KEY) {
    return "H5 地图 Key 未配置，请先填写 VITE_MAP_AMAP_H5_KEY 并重新启动。";
  }

  return "地图服务暂不可用，请检查地图模块配置。";
});

const markers = computed(() => {
  const selfMarker = location.value
    ? [
        {
          id: 1,
          latitude: location.value.latitude,
          longitude: location.value.longitude,
          title: "当前位置",
          iconPath: "/static/logo.png",
          width: 28,
          height: 28,
          callout: {
            content: "当前位置",
            color: "#FFFFFF",
            fontSize: 12,
            borderRadius: 6,
            bgColor: "#065F46",
            padding: 8,
            display: "ALWAYS",
          },
        },
      ]
    : [];

  const towerMarkers = towers.value.map((tower, index) => ({
    id: index + 10,
    latitude: tower.coordinates.latitude,
    longitude: tower.coordinates.longitude,
    title: tower.code,
    width: tower.status === "urgent" ? 26 : 24,
    height: tower.status === "urgent" ? 26 : 24,
    callout: {
      content: tower.code,
      color: "#FFFFFF",
      fontSize: 12,
      borderRadius: 6,
      bgColor: tower.status === "urgent" ? "#8F1515" : "#087F6F",
      padding: 8,
      display: "BYCLICK",
    },
  }));

  return [...selfMarker, ...towerMarkers];
});

const polylines = computed(() =>
  location.value && towers.value[0]
    ? [
        {
          points: [
            {
              latitude: location.value.latitude,
              longitude: location.value.longitude,
            },
            {
              latitude: towers.value[0].coordinates.latitude,
              longitude: towers.value[0].coordinates.longitude,
            },
          ],
          color: "#087F6F",
          width: 4,
          dottedLine: true,
        },
      ]
    : [],
);

const mapHelperText = computed(() => {
  if (error.value) {
    return error.value;
  }

  if (!location.value) {
    return "等待定位完成后显示当前位置与附近塔位。";
  }

  if (isH5Platform && !appConfig.MAP_AMAP_H5_KEY) {
    return "当前为 H5 预览，需先在 manifest.json 的 h5.sdkConfigs.maps 中配置高德 Key，底图才会显示。";
  }

  if (isAppPlusPlatform && !appConfig.MAP_AMAP_APPKEY_ANDROID && !appConfig.MAP_AMAP_APPKEY_IOS) {
    return "App 真机调试可先用标准基座预览；正式云打包前，需要在 manifest.json 的 Maps 模块里配置高德 AppKey。";
  }

  if (!towers.value.length) {
    return `MAP_MODE: ${appConfig.MAP_MODE}，当前暂无可展示的附近塔位。`;
  }

  return `MAP_MODE: ${appConfig.MAP_MODE}，已按 gcj02 坐标展示当前位置、附近塔位与最近塔位连线。`;
});

const load = async () => {
  loading.value = true;
  error.value = "";

  try {
    const [currentLocation, nearby] = await Promise.all([
      locationService.getCurrentLocation(),
      locationService.getNearbyTowers(),
    ]);

    towers.value = nearby;
    location.value = nearby[0]
      ? {
          ...currentLocation,
          nearestTowerCode: nearby[0].code,
        }
      : currentLocation;
  } catch (err) {
    error.value = err instanceof Error ? err.message : "附近塔位加载失败";
  } finally {
    loading.value = false;
  }
};

onLoad(() => {
  load();
});
</script>

<template>
  <view class="screen">
    <PageHeader title="附近塔台" subtitle="结合 GPS 查看就近管辖设备" />

    <GlassPanel padding="md">
      <view class="nearby-page__location">
        <text class="nearby-page__section-title">当前位置</text>
        <text v-if="location" class="nearby-page__location-title">{{ location.address }}</text>
        <text v-if="location" class="nearby-page__location-meta">{{ location.nearestTowerCode }} · {{ location.accuracyText }}</text>
        <text v-else class="nearby-page__location-meta">定位信息加载中...</text>
      </view>
    </GlassPanel>

    <GlassPanel padding="lg">
      <view class="nearby-page__map-shell">
        <map
          v-if="canRenderMap"
          class="nearby-page__native-map"
          :latitude="mapCenter.latitude"
          :longitude="mapCenter.longitude"
          :markers="markers"
          :polyline="polylines"
          :scale="14"
          show-location
        />
        <view v-else class="nearby-page__map-empty">
          <uv-icon name="map" size="22" color="#087F6F" />
          <text>{{ mapEmptyText }}</text>
        </view>
      </view>
      <text class="nearby-page__map-helper">{{ mapHelperText }}</text>
    </GlassPanel>

    <view v-if="loading" class="nearby-page__loading glass-panel">
      <uv-icon name="reload" size="24" color="#087F6F" />
      <text>正在扫描附近塔位...</text>
    </view>

    <GlassPanel v-else-if="error" padding="md" tone="red">
      <view class="nearby-page__error">
        <text>{{ error }}</text>
        <view class="nearby-page__ghost-button" @tap="load">重试</view>
      </view>
    </GlassPanel>

    <view v-else class="nearby-page__list">
      <GlassPanel
        v-for="tower in towers"
        :key="tower.id"
        :tone="tower.status === 'urgent' ? 'red' : tower.status === 'attention' ? 'green' : 'neutral'"
        padding="md"
      >
        <view class="nearby-page__tower">
          <view>
            <text class="nearby-page__tower-code">{{ tower.code }}</text>
            <text class="nearby-page__tower-name">{{ tower.name }}</text>
            <text class="nearby-page__tower-meta">{{ tower.jurisdiction }}</text>
          </view>
          <view class="nearby-page__tower-side">
            <text class="nearby-page__tower-distance">{{ formatDistance(tower.distanceKm) }}</text>
            <text class="nearby-page__tower-status">{{ tower.status }}</text>
          </view>
        </view>
      </GlassPanel>
    </view>
  </view>
</template>

<style scoped lang="scss">
.nearby-page__location,
.nearby-page__error {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.nearby-page__section-title {
  color: var(--pm-text-soft);
  font-size: 22rpx;
}

.nearby-page__location-title {
  color: var(--pm-text);
  font-size: 28rpx;
  font-weight: 600;
}

.nearby-page__location-meta,
.nearby-page__map-helper {
  color: var(--pm-text-soft);
  font-size: 22rpx;
  line-height: 1.6;
}

.nearby-page__map-shell {
  overflow: hidden;
  border-radius: 30rpx;
  background:
    radial-gradient(circle at 30% 30%, rgba(8, 127, 111, 0.2), transparent 24%),
    linear-gradient(180deg, rgba(8, 127, 111, 0.08), rgba(8, 127, 111, 0.04));
}

.nearby-page__native-map {
  width: 100%;
  height: 360rpx;
  border-radius: 30rpx;
  overflow: hidden;
}

.nearby-page__map-empty {
  display: flex;
  min-height: 360rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  color: var(--pm-text-soft);
  text-align: center;
}

.nearby-page__map-helper {
  display: block;
  margin-top: 18rpx;
}

.nearby-page__loading {
  display: flex;
  min-height: 180rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16rpx;
  color: var(--pm-text-soft);
}

.nearby-page__ghost-button {
  align-self: flex-start;
  margin-top: 8rpx;
  padding: 12rpx 18rpx;
  border-radius: 999rpx;
  color: var(--pm-text);
  font-size: 22rpx;
  background: rgba(8, 127, 111, 0.12);
}

.nearby-page__list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.nearby-page__tower {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
}

.nearby-page__tower-code {
  display: block;
  color: var(--pm-text-soft);
  font-size: 22rpx;
}

.nearby-page__tower-name {
  display: block;
  margin-top: 8rpx;
  color: var(--pm-text);
  font-size: 28rpx;
  font-weight: 700;
}

.nearby-page__tower-meta {
  display: block;
  margin-top: 8rpx;
  color: var(--pm-text-soft);
  font-size: 22rpx;
}

.nearby-page__tower-side {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  align-items: flex-end;
}

.nearby-page__tower-distance {
  color: var(--pm-text);
  font-size: 28rpx;
  font-weight: 700;
}

.nearby-page__tower-status {
  color: var(--pm-text-soft);
  font-size: 20rpx;
  text-transform: uppercase;
}
</style>
