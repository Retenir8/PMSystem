import { useEffect, useMemo, useState } from 'react'

import { AlertPanel } from '../features/dashboard/components/AlertPanel'
import { CyberHeader } from '../features/dashboard/components/CyberHeader'
import {
  DashboardDetailOverlay,
  type DashboardDetailPanel,
} from '../features/dashboard/components/DashboardDetailOverlay'
import { DashboardSummaryBar } from '../features/dashboard/components/DashboardSummaryBar'
import { DispatchPanel } from '../features/dashboard/components/DispatchPanel'
import { MapScene } from '../features/dashboard/components/MapScene'
import { WeatherPanel } from '../features/dashboard/components/WeatherPanel'
import {
  createDispatchTask,
  getDashboardOverview,
  getTowerDetail,
} from '../services/dashboardService'
import type {
  AlertRecord,
  DashboardOverview,
  DispatchResult,
  TowerDetail,
} from '../services/types'
import { ToastNotice } from '../shared/ui/ToastNotice'

const riskWeight = {
  high: 3,
  medium: 2,
  low: 1,
} as const

function pickDefaultAlert(alerts: AlertRecord[]) {
  return [...alerts].sort((left, right) => {
    const riskDelta = riskWeight[right.riskLevel] - riskWeight[left.riskLevel]
    if (riskDelta !== 0) {
      return riskDelta
    }

    return right.timestamp.localeCompare(left.timestamp)
  })[0]
}

function pickDefaultStaffId(overview: DashboardOverview) {
  return (
    overview.staff.find((member) => member.status === '待命')?.id ??
    overview.staff[0]?.id ??
    null
  )
}

export function DashboardPage() {
  const [overview, setOverview] = useState<DashboardOverview | null>(null)
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null)
  const [towerDetail, setTowerDetail] = useState<TowerDetail | null>(null)
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null)
  const [dispatchResult, setDispatchResult] = useState<DispatchResult | null>(null)
  const [toastOpen, setToastOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isDispatching, setIsDispatching] = useState(false)
  const [activeDetailPanel, setActiveDetailPanel] =
    useState<DashboardDetailPanel | null>(null)

  useEffect(() => {
    let active = true

    getDashboardOverview()
      .then((data) => {
        if (!active) {
          return
        }

        setOverview(data)
        setSelectedAlertId(pickDefaultAlert(data.alerts)?.id ?? null)
        setSelectedStaffId(pickDefaultStaffId(data))
      })
      .catch(() => {
        if (active) {
          setError('仪表盘数据加载失败，请稍后重试。')
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  const selectedAlert = useMemo(() => {
    if (!overview) {
      return null
    }

    return (
      overview.alerts.find((alert) => alert.id === selectedAlertId) ??
      pickDefaultAlert(overview.alerts) ??
      null
    )
  }, [overview, selectedAlertId])

  useEffect(() => {
    if (!selectedAlert) {
      return
    }

    let active = true

    getTowerDetail(selectedAlert.towerId)
      .then((detail) => {
        if (active) {
          setTowerDetail(detail)
        }
      })
      .catch(() => {
        if (active) {
          setTowerDetail(null)
        }
      })

    return () => {
      active = false
    }
  }, [selectedAlert])

  useEffect(() => {
    if (!toastOpen) {
      return
    }

    const timer = window.setTimeout(() => {
      setToastOpen(false)
    }, 2600)

    return () => {
      window.clearTimeout(timer)
    }
  }, [toastOpen])

  const selectedTowerId = selectedAlert?.towerId ?? towerDetail?.tower.id ?? null
  const selectedTowerName =
    towerDetail?.tower.name ??
    overview?.towers.find((tower) => tower.id === selectedTowerId)?.name ??
    '目标塔位'
  const selectedStaff =
    overview?.staff.find((member) => member.id === selectedStaffId) ?? null

  async function handleDispatch() {
    if (!overview || !selectedAlert || !selectedStaffId) {
      return
    }

    setIsDispatching(true)

    try {
      const summary = `清理 ${selectedTowerName} ${selectedAlert.title}`
      const result = await createDispatchTask({
        alertId: selectedAlert.id,
        towerId: selectedAlert.towerId,
        assigneeId: selectedStaffId,
        summary,
      })

      setDispatchResult(result)
      setToastOpen(true)
      setOverview((current) => {
        if (!current) {
          return current
        }

        return {
          ...current,
          summary: {
            ...current.summary,
            todayDispatches: current.summary.todayDispatches + 1,
          },
          staff: current.staff.map((member) =>
            member.id === selectedStaffId
              ? {
                  ...member,
                  status: '作业中',
                  etaMinutes: 0,
                }
              : member,
          ),
        }
      })
    } finally {
      setIsDispatching(false)
    }
  }

  function handleAlertSelect(alertId: string) {
    setSelectedAlertId(alertId)
    if (overview) {
      setSelectedStaffId(pickDefaultStaffId(overview))
    }
  }

  function handleTowerSelect(towerId: string) {
    if (!overview) {
      return
    }

    const towerAlerts = overview.alerts.filter((alert) => alert.towerId === towerId)
    const nextAlert = pickDefaultAlert(towerAlerts)

    if (nextAlert) {
      setSelectedAlertId(nextAlert.id)
      setSelectedStaffId(pickDefaultStaffId(overview))
    }
  }

  if (loading) {
    return (
      <div className="dashboard-shell flex h-[100dvh] items-center justify-center px-6 py-4">
        <div className="tech-card w-full max-w-md px-6 py-6 text-center text-slate-100">
          <div className="panel-corners">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="relative z-[1]">
            <div className="font-display text-lg tracking-[0.22em] text-cyan-100">
              大屏数据接入中
            </div>
            <div className="mt-3 text-sm tracking-[0.14em] text-slate-300/82">
              正在装载线路台账、环境感知和工单派发链路...
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (error || !overview) {
    return (
      <div className="dashboard-shell flex h-[100dvh] items-center justify-center px-6 py-4">
        <div className="tech-card w-full max-w-md px-6 py-6 text-center text-slate-100">
          <div className="panel-corners">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="relative z-[1]">
            <div className="font-display text-lg tracking-[0.22em] text-rose-200">
              数据链路异常
            </div>
            <div className="mt-3 text-sm tracking-[0.14em] text-slate-300/82">
              {error ?? '未能装载仪表盘数据。'}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <main className="dashboard-shell mx-auto flex h-[100dvh] w-[calc(100vw-12px)] max-w-[2560px] flex-col gap-2 px-3 py-2 text-slate-100 xl:gap-3 xl:px-4 xl:py-3">
        <CyberHeader summary={overview.summary} />

        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(170px,22vh)] gap-2 xl:grid-rows-[minmax(0,1fr)_minmax(196px,23vh)] xl:gap-3">
          <MapScene
            towers={overview.towers}
            alerts={overview.alerts}
            onlineRate={overview.summary.onlineRate}
            selectedTowerId={selectedTowerId}
            onSelectTower={handleTowerSelect}
          />

          <DashboardSummaryBar
            alerts={overview.alerts}
            selectedAlert={selectedAlert}
            towerDetail={towerDetail}
            selectedStaff={selectedStaff}
            dispatchMessage={dispatchResult?.message ?? null}
            isDispatching={isDispatching}
            onDispatch={handleDispatch}
            onOpenDetail={setActiveDetailPanel}
          />
        </div>
      </main>

      <ToastNotice
        open={toastOpen}
        title="派发成功"
        message={dispatchResult?.message ?? '工单派发已完成。'}
        onClose={() => setToastOpen(false)}
      />

      <DashboardDetailOverlay
        open={activeDetailPanel !== null}
        title={
          activeDetailPanel === 'alerts'
            ? '实时预警详情'
            : activeDetailPanel === 'weather'
              ? '环境监测详情'
              : '协同派单详情'
        }
        onClose={() => setActiveDetailPanel(null)}
      >
        {activeDetailPanel === 'alerts' ? (
          <AlertPanel
            alerts={overview.alerts}
            selectedAlertId={selectedAlert?.id ?? null}
            onSelectAlert={handleAlertSelect}
          />
        ) : null}
        {activeDetailPanel === 'weather' ? (
          <WeatherPanel
            detail={towerDetail}
            fallbackSeries={overview.weatherSeries}
          />
        ) : null}
        {activeDetailPanel === 'dispatch' ? (
          <DispatchPanel
            alert={selectedAlert}
            towerName={selectedTowerName}
            staff={overview.staff}
            selectedStaffId={selectedStaffId}
            onSelectStaff={setSelectedStaffId}
            onDispatch={handleDispatch}
            isDispatching={isDispatching}
            dispatchMessage={dispatchResult?.message ?? null}
          />
        ) : null}
      </DashboardDetailOverlay>
    </>
  )
}
