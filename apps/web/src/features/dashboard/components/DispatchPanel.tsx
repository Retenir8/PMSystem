import { ClipboardCheck, Send, UserRound } from 'lucide-react'

import type { AlertRecord, DispatchStaff } from '../../../services/types'
import { TechCard } from '../../../shared/ui/TechCard'

interface DispatchPanelProps {
  alert: AlertRecord | null
  towerName: string
  staff: DispatchStaff[]
  selectedStaffId: string | null
  onSelectStaff: (staffId: string) => void
  onDispatch: () => void
  isDispatching: boolean
  dispatchMessage?: string | null
}

export function DispatchPanel({
  alert,
  towerName,
  staff,
  selectedStaffId,
  onSelectStaff,
  onDispatch,
  isDispatching,
  dispatchMessage,
}: DispatchPanelProps) {
  const selectedStaff =
    staff.find((member) => member.id === selectedStaffId) ?? staff[0] ?? null
  const taskSummary = alert
    ? `清理 ${towerName} ${alert.title}`
    : '等待选中告警后生成任务摘要'

  return (
    <TechCard
      title="协同作业与工单派发"
      className="h-full min-h-0 animate-fade-slide-in [animation-delay:300ms]"
      contentClassName="h-full"
      headerAction={
        <div className="rounded-full border border-cyan-400/20 px-3 py-1 text-xs tracking-[0.16em] text-cyan-200/78">
          一键派发闭环
        </div>
      }
    >
      <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-3 xl:gap-4">
        <div className="rounded-[20px] border border-cyan-400/14 bg-slate-950/55 p-3 xl:p-4">
          <div className="flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-300/72">
            <ClipboardCheck className="h-4 w-4" />
            任务生成
          </div>
          <div className="mt-2.5 font-display text-base tracking-[0.12em] text-cyan-100 xl:mt-3 xl:text-lg xl:tracking-[0.14em]">
            {taskSummary}
          </div>
          <div className="mt-2 text-sm leading-5 text-slate-300/80">
            {alert
              ? '系统已根据当前告警风险级别、环境条件与可调度人员状态生成工单草稿。'
              : '请在左侧预警列表或地图中先选中一个告警点位。'}
          </div>
        </div>

        <div className="min-h-0 rounded-[20px] border border-cyan-400/14 bg-slate-950/55 p-2.5 xl:p-3">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-xs tracking-[0.18em] text-cyan-300/72">
              附近可调度人员
            </div>
            <div className="text-xs tracking-[0.18em] text-slate-400">
              已同步移动端状态
            </div>
          </div>

          <div className="mask-fade-bottom flex h-full min-h-0 flex-col gap-2.5 overflow-auto pr-1">
            {staff.map((member) => {
              const active = member.id === selectedStaff?.id

              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => onSelectStaff(member.id)}
                  className={[
                    'rounded-[18px] border px-3 py-2.5 text-left transition duration-200 xl:py-3',
                    active
                      ? 'border-cyan-300/35 bg-cyan-500/10'
                      : 'border-cyan-400/12 bg-slate-950/40 hover:border-cyan-300/28',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-cyan-400/10 p-2 text-cyan-300">
                        <UserRound className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="font-display text-[15px] tracking-[0.12em] text-cyan-100 xl:text-base">
                          {member.name}
                        </div>
                        <div className="text-sm tracking-[0.1em] text-slate-400">
                          {member.specialty}
                        </div>
                      </div>
                    </div>
                    <span
                      className={[
                        'rounded-full border px-2 py-1 text-xs tracking-[0.12em]',
                        member.status === '待命'
                          ? 'border-emerald-300/25 bg-emerald-500/10 text-emerald-200'
                          : 'border-amber-300/25 bg-amber-500/10 text-amber-100',
                      ].join(' ')}
                    >
                      {member.status}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-sm text-slate-300/82">
                    <span>距离 {member.distanceKm.toFixed(1)} 千米</span>
                    <span>{member.etaMinutes > 0 ? `${member.etaMinutes} 分钟到场` : '任务处理中'}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid gap-2.5 xl:gap-3">
          {dispatchMessage ? (
            <div className="rounded-[18px] border border-emerald-300/20 bg-emerald-500/8 px-4 py-3 text-sm text-emerald-100/90">
              {dispatchMessage}
            </div>
          ) : null}
          <button
            type="button"
            onClick={onDispatch}
            disabled={!alert || !selectedStaff || isDispatching}
            className="group relative overflow-hidden rounded-[18px] border border-cyan-300/30 bg-gradient-to-r from-cyan-500/20 to-sky-400/20 px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45 xl:py-4"
          >
            <span className="absolute inset-y-0 left-[-30%] w-[30%] bg-gradient-to-r from-transparent via-cyan-200/25 to-transparent transition duration-700 group-hover:left-[120%]" />
            <span className="relative z-[1] flex items-center justify-between">
              <span>
                <span className="block font-display text-lg tracking-[0.16em] text-cyan-100">
                  {isDispatching ? '派发中...' : '一键派发'}
                </span>
                <span className="mt-1 block text-sm text-slate-300/82">
                  {selectedStaff
                    ? `目标人员：${selectedStaff.name}`
                    : '等待选择可调度人员'}
                </span>
              </span>
              <Send className="h-5 w-5 text-cyan-200 transition group-hover:translate-x-1" />
            </span>
          </button>
        </div>
      </div>
    </TechCard>
  )
}
