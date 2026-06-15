<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import { computed, ref } from "vue";
import AppTabBar from "@/components/AppTabBar.vue";
import GlassPanel from "@/components/GlassPanel.vue";
import DashboardTab from "@/features/dashboard/DashboardTab.vue";
import ProfileTab from "@/features/profile/ProfileTab.vue";
import TaskCenterTab from "@/features/tasks/TaskCenterTab.vue";
import { useAppBootstrap } from "@/composables/useAppBootstrap";
import { useSocketStore } from "@/stores/socket";
import { useWorkerStore } from "@/stores/worker";
import { formatWorkerStatus } from "@/utils/format";

const activeTab = ref<"home" | "tasks" | "profile">("home");
const { booting, bootError, bootstrap } = useAppBootstrap();
const socketStore = useSocketStore();
const workerStore = useWorkerStore();

onLoad(() => {
  bootstrap();
});

const connectionLabel = computed(() => (socketStore.connected ? "调度同步中" : "Socket 未连接"));

const openTaskDetail = (taskId: string) => {
  uni.navigateTo({
    url: `/pages/task-detail/index?taskId=${taskId}`,
  });
};

const navigateTo = (path: string) => {
  uni.navigateTo({
    url: path,
  });
};
</script>

<template>
  <view class="screen root-screen">
    <view class="root-screen__topbar">
      <view class="root-screen__branding">
        <text class="root-screen__eyebrow">PMSystem Mobile</text>
        <text class="root-screen__title">输电线路现场工作台</text>
      </view>
      <view class="root-screen__pills">
        <view class="root-screen__pill" :class="{ 'root-screen__pill--online': socketStore.connected }">{{ connectionLabel }}</view>
        <view class="root-screen__pill">{{ formatWorkerStatus(workerStore.currentStatus) }}</view>
      </view>
    </view>

    <GlassPanel v-if="bootError" padding="lg">
      <view class="root-screen__fallback">
        <text class="root-screen__fallback-title">应用初始化失败</text>
        <text class="root-screen__fallback-desc">{{ bootError }}</text>
        <button class="root-screen__retry" @tap="bootstrap">重新加载</button>
      </view>
    </GlassPanel>

    <scroll-view v-else class="root-screen__scroll" scroll-y>
      <view v-if="booting" class="root-screen__loading glass-panel">
        <uv-icon name="reload" size="24" color="#087F6F" />
        <text>正在连接调度中枢与现场数据...</text>
      </view>

      <DashboardTab
        v-show="activeTab === 'home' && !booting"
        @open-task="openTaskDetail"
        @open-report="navigateTo('/pages/report/index')"
        @open-nearby="navigateTo('/pages/nearby-towers/index')"
        @open-knowledge="navigateTo('/pages/knowledge/index')"
      />
      <TaskCenterTab v-show="activeTab === 'tasks' && !booting" @open-task="openTaskDetail" />
      <ProfileTab v-show="activeTab === 'profile' && !booting" />
    </scroll-view>

    <AppTabBar v-model="activeTab" />
  </view>
</template>

<style scoped lang="scss">
.root-screen {
  display: flex;
  flex-direction: column;
  gap: 22rpx;
}

.root-screen__topbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18rpx;
}

.root-screen__branding {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.root-screen__eyebrow {
  color: var(--pm-text-soft);
  font-size: 22rpx;
  letter-spacing: 2rpx;
}

.root-screen__title {
  color: var(--pm-text);
  font-size: 38rpx;
  font-weight: 700;
}

.root-screen__pills {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  align-items: flex-end;
}

.root-screen__pill {
  padding: 10rpx 16rpx;
  border-radius: 999rpx;
  color: var(--pm-text-soft);
  font-size: 20rpx;
  background: rgba(8, 127, 111, 0.12);
}

.root-screen__pill--online {
  color: var(--pm-green);
}

.root-screen__scroll {
  height: calc(100vh - 200rpx);
  padding-bottom: 180rpx;
}

.root-screen__loading,
.root-screen__fallback {
  display: flex;
  min-height: 220rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16rpx;
  text-align: center;
}

.root-screen__loading {
  color: var(--pm-text-soft);
}

.root-screen__fallback-title {
  color: var(--pm-text);
  font-size: 30rpx;
  font-weight: 700;
}

.root-screen__fallback-desc {
  color: var(--pm-text-soft);
  font-size: 22rpx;
  line-height: 1.6;
}

.root-screen__retry {
  margin-top: 8rpx;
  padding: 16rpx 24rpx;
  border-radius: 999rpx;
  color: #ffffff;
  font-size: 24rpx;
  font-weight: 600;
  background: #087f6f;
}
</style>
