<script setup lang="ts">
import DataWidget from "@/components/DataWidget.vue";
import GlassPanel from "@/components/GlassPanel.vue";
import SectionHeader from "@/components/SectionHeader.vue";
import { useSocketStore } from "@/stores/socket";
import { useWorkerStore } from "@/stores/worker";
import { formatPercent, formatWorkerStatus } from "@/utils/format";

const workerStore = useWorkerStore();
const socketStore = useSocketStore();
</script>

<template>
  <view class="profile-tab">
    <GlassPanel padding="lg">
      <view class="profile-tab__hero">
        <view class="profile-tab__avatar">{{ workerStore.profile?.avatarLabel ?? "PM" }}</view>
        <view class="profile-tab__info">
          <text class="profile-tab__name">{{ workerStore.profile?.name ?? "未登录工人" }}</text>
          <text class="profile-tab__meta">{{ workerStore.profile?.employeeId }} · {{ workerStore.profile?.teamName }}</text>
          <text class="profile-tab__meta">{{ workerStore.profile?.roleLabel }} · {{ workerStore.profile?.shiftLabel }}</text>
        </view>
        <view class="profile-tab__status">
          <text class="profile-tab__status-label">当前状态</text>
          <text class="profile-tab__status-value">{{ formatWorkerStatus(workerStore.currentStatus) }}</text>
          <text class="profile-tab__status-sync">{{ socketStore.connected ? "Socket 已同步" : "Socket 未连接" }}</text>
        </view>
      </view>
    </GlassPanel>

    <SectionHeader title="月度绩效" hint="与中控绩效模块呼应" />
    <view class="profile-tab__metrics">
      <DataWidget label="消除隐患" :value="workerStore.profile?.metrics.mitigatedCountMonth ?? 0" tone="green" helper="本月闭环处理数量" />
      <DataWidget
        label="按时完成率"
        :value="workerStore.profile ? Number(formatPercent(workerStore.profile.metrics.onTimeRate).replace('%', '')) : 0"
        suffix="%"
        helper="中控统计口径一致"
      />
    </view>

    <SectionHeader title="个人面板" hint="帮助与设置占位" />
    <view class="profile-tab__cards">
      <GlassPanel padding="md">
        <view class="profile-tab__card">
          <uv-icon name="setting" size="20" color="#087F6F" />
          <text class="profile-tab__card-title">设备与权限</text>
          <text class="profile-tab__card-desc">后续将接入定位、相机、消息通知和版本升级配置。</text>
        </view>
      </GlassPanel>
      <GlassPanel padding="md">
        <view class="profile-tab__card">
          <uv-icon name="question-circle" size="20" color="#A95C00" />
          <text class="profile-tab__card-title">帮助与支援</text>
          <text class="profile-tab__card-desc">后续接入一键请求班组支援、知识库帮助和常见问题。</text>
        </view>
      </GlassPanel>
    </view>
  </view>
</template>

<style scoped lang="scss">
.profile-tab {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.profile-tab__hero {
  display: flex;
  gap: 20rpx;
}

.profile-tab__avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 104rpx;
  height: 104rpx;
  border-radius: 32rpx;
  color: #ffffff;
  font-size: 36rpx;
  font-weight: 700;
  background: linear-gradient(135deg, #087f6f, #065f54);
  box-shadow: var(--pm-shadow-green);
}

.profile-tab__info {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 10rpx;
}

.profile-tab__name {
  color: var(--pm-text);
  font-size: 34rpx;
  font-weight: 700;
}

.profile-tab__meta {
  color: var(--pm-text-soft);
  font-size: 22rpx;
  line-height: 1.5;
}

.profile-tab__status {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  align-items: flex-end;
}

.profile-tab__status-label {
  color: var(--pm-text-soft);
  font-size: 20rpx;
}

.profile-tab__status-value {
  color: var(--pm-green);
  font-size: 26rpx;
  font-weight: 700;
}

.profile-tab__status-sync {
  color: var(--pm-text-soft);
  font-size: 20rpx;
}

.profile-tab__metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18rpx;
}

.profile-tab__cards {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.profile-tab__card {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.profile-tab__card-title {
  color: var(--pm-text);
  font-size: 28rpx;
  font-weight: 600;
}

.profile-tab__card-desc {
  color: var(--pm-text-soft);
  font-size: 22rpx;
  line-height: 1.6;
}
</style>
