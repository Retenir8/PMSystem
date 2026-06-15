import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import {
  AlertTriangle,
  Bell,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Filter,
  History,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UploadCloud,
  UserCheck,
  Users,
  XCircle,
  Zap,
} from 'lucide-react'

import { CyberHeader } from '../features/dashboard/components/CyberHeader'
import {
  buildCollaborationSummary,
  getCollaborationOverview,
  type CollaborationAgentOutput,
  type CollaborationOverview,
  type CollaborationPriority,
  type CollaborationReviewStatus,
  type CollaborationTask,
  type CollaborationTaskStatus,
  type CollaborationWorker,
  type CollaborationWorkerStatus,
} from '../services/collaborationService'
import type { RiskLevel } from '../services/types'
import { TechCard } from '../shared/ui/TechCard'
import { ToastNotice } from '../shared/ui/ToastNotice'

type TaskStatusFilter = '全部' | CollaborationTaskStatus

const statusFilters: TaskStatusFilter[] = [
  '全部',
  '待派发',
  '已派发',
  '进行中',
  '待审核',
  '异常',
  '已完成',
]

const statusClass: Record<CollaborationTaskStatus, string> = {
  待派发: 'border-sky-300/24 bg-sky-400/10 text-sky-100',
  已派发: 'border-cyan-300/24 bg-cyan-400/10 text-cyan-100',
  进行中: 'border-emerald-300/24 bg-emerald-400/10 text-emerald-100',
  待审核: 'border-amber-300/26 bg-amber-400/12 text-amber-100',
  已完成: 'border-slate-300/18 bg-slate-400/10 text-slate-200',
  异常: 'border-rose-300/28 bg-rose-500/12 text-rose-100',
}

const priorityClass: Record<CollaborationPriority, string> = {
  紧急: 'border-rose-300/32 bg-rose-500/14 text-rose-100',
  高: 'border-amber-300/30 bg-amber-400/12 text-amber-100',
  中: 'border-cyan-300/24 bg-cyan-400/10 text-cyan-100',
  低: 'border-slate-300/18 bg-slate-400/10 text-slate-200',
}

const riskLabel: Record<RiskLevel, string> = {
  high: '高风险',
  medium: '中风险',
  low: '低风险',
}

const riskClass: Record<RiskLevel, string> = {
  high: 'border-rose-300/30 bg-rose-500/12 text-rose-100',
  medium: 'border-amber-300/28 bg-amber-400/12 text-amber-100',
  low: 'border-emerald-300/22 bg-emerald-400/10 text-emerald-100',
}

const workerStatusClass: Record<CollaborationWorkerStatus, string> = {
  在线: 'border-emerald-300/24 bg-emerald-400/10 text-emerald-100',
  作业中: 'border-cyan-300/24 bg-cyan-400/10 text-cyan-100',
  休整: 'border-amber-300/22 bg-amber-400/10 text-amber-100',
  离线: 'border-slate-300/18 bg-slate-400/10 text-slate-300',
}

const reviewStatusClass: Record<CollaborationReviewStatus, string> = {
  未提交: 'border-slate-300/18 bg-slate-400/10 text-slate-300',
  待审核: 'border-amber-300/26 bg-amber-400/12 text-amber-100',
  已通过: 'border-emerald-300/24 bg-emerald-400/10 text-emerald-100',
  已驳回: 'border-rose-300/28 bg-rose-500/12 text-rose-100',
}

const agentToneClass: Record<CollaborationAgentOutput['tone'], string> = {
  cyan: 'border-cyan-300/18 bg-cyan-400/10 text-cyan-100',
  emerald: 'border-emerald-300/18 bg-emerald-400/10 text-emerald-100',
  amber: 'border-amber-300/20 bg-amber-400/10 text-amber-100',
  rose: 'border-rose-300/22 bg-rose-500/10 text-rose-100',
}

function formatInteger(value: number) {
  return new Intl.NumberFormat('zh-CN').format(value)
}

function formatActionTime() {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date())
}

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
}

function getSearchText(task: CollaborationTask) {
  return [
    task.code,
    task.title,
    task.status,
    task.priority,
    task.source,
    task.lineName,
    task.towerName,
    task.location,
    task.ownerName,
    task.description,
  ]
    .join(' ')
    .toLowerCase()
}

function filterTasks(
  tasks: CollaborationTask[],
  statusFilter: TaskStatusFilter,
  query: string,
) {
  const keyword = query.trim().toLowerCase()

  return tasks.filter((task) => {
    if (statusFilter !== '全部' && task.status !== statusFilter) {
      return false
    }

    return keyword ? getSearchText(task).includes(keyword) : true
  })
}

function appendLog(
  task: CollaborationTask,
  action: string,
  detail: string,
  operator = '调度台',
) {
  return {
    ...task,
    logs: [
      {
        id: createId('LOG'),
        at: formatActionTime(),
        operator,
        action,
        detail,
      },
      ...task.logs,
    ],
  }
}

function pickAssignableWorker(workers: CollaborationWorker[]) {
  return (
    workers.find((worker) => worker.status === '在线') ??
    workers.find((worker) => worker.status !== '离线') ??
    workers[0] ??
    null
  )
}

function buildWorkerNames(task: CollaborationTask, workers: CollaborationWorker[]) {
  const names = task.assignedWorkerIds
    .map((workerId) => workers.find((worker) => worker.id === workerId)?.name)
    .filter((name): name is string => Boolean(name))

  return names.length > 0 ? names.join('、') : '未指派'
}

function StatusBadge({ status }: { status: CollaborationTaskStatus }) {
  return (
    <span className={`inline-flex whitespace-nowrap border px-2.5 py-1 text-xs tracking-[0.12em] ${statusClass[status]}`}>
      {status}
    </span>
  )
}

function PriorityBadge({ priority }: { priority: CollaborationPriority }) {
  return (
    <span className={`inline-flex whitespace-nowrap border px-2 py-0.5 text-xs tracking-[0.12em] ${priorityClass[priority]}`}>
      {priority}
    </span>
  )
}

function RiskBadge({ riskLevel }: { riskLevel: RiskLevel }) {
  return (
    <span className={`inline-flex whitespace-nowrap border px-2 py-0.5 text-xs tracking-[0.12em] ${riskClass[riskLevel]}`}>
      {riskLabel[riskLevel]}
    </span>
  )
}

function WorkerStatusBadge({ status }: { status: CollaborationWorkerStatus }) {
  return (
    <span className={`inline-flex whitespace-nowrap border px-2 py-0.5 text-xs tracking-[0.12em] ${workerStatusClass[status]}`}>
      {status}
    </span>
  )
}

function ReviewBadge({ status }: { status: CollaborationReviewStatus }) {
  return (
    <span className={`inline-flex whitespace-nowrap border px-2.5 py-1 text-xs tracking-[0.12em] ${reviewStatusClass[status]}`}>
      {status}
    </span>
  )
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-2 overflow-hidden border border-cyan-400/12 bg-slate-950/54">
      <div
        className="h-full bg-gradient-to-r from-cyan-300 via-emerald-300 to-amber-200 shadow-[0_0_18px_rgba(20,184,166,0.24)]"
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  )
}

function MetricTile({
  icon: Icon,
  label,
  value,
  note,
  tone = 'cyan',
}: {
  icon: typeof Users
  label: string
  value: string
  note: string
  tone?: 'cyan' | 'rose' | 'amber' | 'emerald' | 'slate'
}) {
  const toneClass = {
    cyan: 'border-cyan-300/15 bg-cyan-400/10 text-cyan-100',
    rose: 'border-rose-300/18 bg-rose-500/10 text-rose-100',
    amber: 'border-amber-300/18 bg-amber-400/10 text-amber-100',
    emerald: 'border-emerald-300/18 bg-emerald-400/10 text-emerald-100',
    slate: 'border-slate-300/14 bg-slate-400/10 text-slate-100',
  }[tone]

  return (
    <div className={`min-w-0 border px-4 py-3 ${toneClass}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="truncate text-xs tracking-[0.14em] text-slate-300/72">{label}</span>
        <Icon className="h-4 w-4 shrink-0 opacity-80" />
      </div>
      <div className="mt-2 flex items-end gap-2">
        <span className="font-display text-2xl leading-none tracking-[0.04em]">{value}</span>
        <span className="mb-0.5 min-w-0 truncate text-xs text-slate-300/64">{note}</span>
      </div>
    </div>
  )
}

function ActionButton({
  icon: Icon,
  label,
  onClick,
  tone = 'cyan',
  disabled = false,
}: {
  icon: typeof Plus
  label: string
  onClick: () => void
  tone?: 'cyan' | 'emerald' | 'amber' | 'rose' | 'slate'
  disabled?: boolean
}) {
  const toneClass = {
    cyan: 'border-cyan-300/22 bg-cyan-400/10 text-cyan-100 hover:border-cyan-200/42',
    emerald: 'border-emerald-300/22 bg-emerald-400/10 text-emerald-100 hover:border-emerald-200/42',
    amber: 'border-amber-300/24 bg-amber-400/10 text-amber-100 hover:border-amber-200/42',
    rose: 'border-rose-300/24 bg-rose-500/10 text-rose-100 hover:border-rose-200/42',
    slate: 'border-slate-300/18 bg-slate-500/10 text-slate-200 hover:border-slate-200/36',
  }[tone]

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={[
        'inline-flex min-h-9 items-center justify-center gap-2 border px-3 text-sm tracking-[0.08em] transition',
        toneClass,
        disabled ? 'cursor-not-allowed opacity-45' : '',
      ].join(' ')}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  )
}

function EmptySelection() {
  return (
    <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center text-slate-300/74">
      <ClipboardCheck className="h-12 w-12 text-cyan-200/56" />
      <div className="mt-4 text-sm tracking-[0.16em]">请选择一张协同工单</div>
    </div>
  )
}

function TaskList({
  tasks,
  workers,
  selectedTaskId,
  query,
  statusFilter,
  onQueryChange,
  onStatusFilterChange,
  onSelectTask,
  onCreateTask,
  onRefresh,
  onUrgeTask,
}: {
  tasks: CollaborationTask[]
  workers: CollaborationWorker[]
  selectedTaskId: string | null
  query: string
  statusFilter: TaskStatusFilter
  onQueryChange: (query: string) => void
  onStatusFilterChange: (status: TaskStatusFilter) => void
  onSelectTask: (taskId: string) => void
  onCreateTask: () => void
  onRefresh: () => void
  onUrgeTask: (taskId: string) => void
}) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
        <label className="flex min-w-0 items-center gap-2 border border-cyan-400/14 bg-slate-950/42 px-3 py-2 text-sm text-slate-100 focus-within:border-cyan-300/34">
          <Search className="h-4 w-4 shrink-0 text-cyan-300/64" />
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="搜索工单、塔位、负责人"
            className="min-w-0 flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-400/64"
          />
        </label>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex h-full items-center justify-center border border-cyan-400/14 bg-slate-950/42 px-3 text-cyan-100 transition hover:border-cyan-300/34"
          title="刷新"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onCreateTask}
          className="inline-flex h-full items-center justify-center gap-2 border border-emerald-300/24 bg-emerald-400/10 px-3 text-sm tracking-[0.08em] text-emerald-100 transition hover:border-emerald-200/42"
        >
          <Plus className="h-4 w-4" />
          新建
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1 xl:grid-cols-7">
        {statusFilters.map((item) => {
          const active = item === statusFilter

          return (
            <button
              key={item}
              type="button"
              onClick={() => onStatusFilterChange(item)}
              className={[
                'border px-2 py-1.5 text-xs tracking-[0.1em] transition',
                active
                  ? 'border-cyan-300/34 bg-cyan-300/12 text-cyan-100'
                  : 'border-cyan-400/10 bg-slate-950/30 text-slate-300/70 hover:text-cyan-100',
              ].join(' ')}
            >
              {item}
            </button>
          )
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {tasks.length === 0 ? (
          <div className="flex h-full min-h-[260px] flex-col items-center justify-center border border-dashed border-cyan-300/16 bg-slate-950/28 px-6 text-center">
            <Filter className="h-10 w-10 text-cyan-200/58" />
            <div className="mt-4 text-sm tracking-[0.16em] text-cyan-100">没有匹配工单</div>
            <div className="mt-2 text-sm leading-6 text-slate-300/72">调整筛选条件或新建协同任务。</div>
          </div>
        ) : (
          <div className="grid gap-2">
            {tasks.map((task) => {
              const selected = task.id === selectedTaskId
              const workerNames = buildWorkerNames(task, workers)

              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onSelectTask(task.id)}
                  className={[
                    'group border px-3 py-3 text-left transition outline-none',
                    selected
                      ? 'border-cyan-300/34 bg-cyan-300/10 shadow-[0_0_18px_rgba(20,184,166,0.1)]'
                      : 'border-cyan-400/10 bg-slate-950/26 hover:border-cyan-300/24 hover:bg-cyan-300/6',
                  ].join(' ')}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs tracking-[0.1em] text-cyan-300/62">{task.code}</div>
                      <div className="mt-1 line-clamp-2 text-sm font-semibold leading-5 text-slate-100">
                        {task.title}
                      </div>
                    </div>
                    <StatusBadge status={task.status} />
                  </div>

                  <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
                    <PriorityBadge priority={task.priority} />
                    <RiskBadge riskLevel={task.riskLevel} />
                    <span className="truncate text-xs text-slate-300/66">{task.towerName}</span>
                  </div>

                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between gap-3 text-xs text-slate-300/68">
                      <span className="truncate">{workerNames}</span>
                      <span className="tabular-nums">{task.progress}%</span>
                    </div>
                    <ProgressBar value={task.progress} />
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3 text-xs text-slate-400">
                    <span className="truncate">{task.location}</span>
                    <span className="shrink-0 text-amber-100/78">{task.dueAt}</span>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-cyan-400/8 pt-2">
                    <span className="text-xs text-slate-400">催办 {task.urgeCount}</span>
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(event) => {
                        event.stopPropagation()
                        onUrgeTask(task.id)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          event.stopPropagation()
                          onUrgeTask(task.id)
                        }
                      }}
                      className="inline-flex items-center gap-1 border border-amber-300/18 bg-amber-400/10 px-2 py-1 text-xs text-amber-100 transition hover:border-amber-200/36"
                    >
                      <Bell className="h-3.5 w-3.5" />
                      催办
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 border border-cyan-400/10 bg-slate-950/28 px-3 py-2">
      <div className="text-xs tracking-[0.14em] text-cyan-300/58">{label}</div>
      <div className="mt-1 truncate text-sm text-slate-100">{value}</div>
    </div>
  )
}

function TaskDetail({
  task,
  workers,
  selectedWorker,
  onAssignWorker,
  onUpdateProgress,
  onSubmitReview,
  onApprove,
  onReject,
  onConfirmComplete,
  onUrge,
  onToggleSubtask,
}: {
  task: CollaborationTask | null
  workers: CollaborationWorker[]
  selectedWorker: CollaborationWorker | null
  onAssignWorker: () => void
  onUpdateProgress: () => void
  onSubmitReview: () => void
  onApprove: () => void
  onReject: () => void
  onConfirmComplete: () => void
  onUrge: () => void
  onToggleSubtask: (subtaskId: string) => void
}) {
  if (!task) {
    return <EmptySelection />
  }

  const workerNames = buildWorkerNames(task, workers)

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      <div className="border-b border-cyan-400/10 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs tracking-[0.16em] text-cyan-300/68">{task.code}</span>
              <StatusBadge status={task.status} />
              <PriorityBadge priority={task.priority} />
              <RiskBadge riskLevel={task.riskLevel} />
            </div>
            <h2 className="mt-2 line-clamp-2 font-display text-xl tracking-[0.08em] text-cyan-100">
              {task.title}
            </h2>
          </div>
          <ReviewBadge status={task.reviewStatus} />
        </div>

        <div className="mt-4 grid gap-2 lg:grid-cols-4">
          <ActionButton
            icon={UserCheck}
            label={selectedWorker ? `指派 ${selectedWorker.name}` : '指派人员'}
            onClick={onAssignWorker}
            disabled={!selectedWorker}
          />
          <ActionButton icon={Zap} label="更新进度" onClick={onUpdateProgress} tone="emerald" />
          <ActionButton icon={ClipboardCheck} label="发起审批" onClick={onSubmitReview} tone="amber" />
          <ActionButton icon={Bell} label="催办" onClick={onUrge} tone="amber" />
          <ActionButton icon={ShieldCheck} label="审核通过" onClick={onApprove} tone="emerald" />
          <ActionButton icon={XCircle} label="审核驳回" onClick={onReject} tone="rose" />
          <ActionButton icon={CheckCircle2} label="确认完成" onClick={onConfirmComplete} tone="cyan" />
        </div>
      </div>

      <div className="grid gap-2 lg:grid-cols-4">
        <DetailField label="作业位置" value={task.location} />
        <DetailField label="线路塔位" value={`${task.lineName} / ${task.towerName}`} />
        <DetailField label="协同人员" value={workerNames} />
        <DetailField label="截止时间" value={task.dueAt} />
        <DetailField label="来源" value={task.source} />
        <DetailField label="负责人" value={task.ownerName} />
        <DetailField label="审核员" value={task.reviewer} />
        <DetailField label="创建时间" value={task.createdAt} />
      </div>

      <div className="grid min-h-0 gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
        <div className="min-w-0">
          <div className="mb-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-300/72">
              <Clock className="h-4 w-4" />
              作业进度
            </div>
            <span className="font-display text-lg text-cyan-100 tabular-nums">{task.progress}%</span>
          </div>
          <ProgressBar value={task.progress} />

          <div className="mt-4 border border-cyan-400/10 bg-slate-950/28 px-4 py-3">
            <div className="text-xs tracking-[0.16em] text-cyan-300/64">任务说明</div>
            <p className="mt-2 text-sm leading-6 text-slate-200/84">{task.description}</p>
          </div>

          <div className="mt-4 grid gap-2">
            {task.subtasks.map((subtask) => (
              <button
                key={subtask.id}
                type="button"
                onClick={() => onToggleSubtask(subtask.id)}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border border-cyan-400/10 bg-slate-950/26 px-3 py-2 text-left transition hover:border-cyan-300/24"
              >
                {subtask.done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                ) : (
                  <Clock className="h-4 w-4 text-amber-300" />
                )}
                <span className={['truncate text-sm', subtask.done ? 'text-slate-300/70' : 'text-slate-100'].join(' ')}>
                  {subtask.title}
                </span>
                <span className="text-xs text-slate-400">{subtask.owner}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="min-w-0">
          <div className="border border-cyan-400/10 bg-slate-950/28 px-4 py-3">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-300/72">
                <ShieldCheck className="h-4 w-4" />
                审核处理
              </div>
              <ReviewBadge status={task.reviewStatus} />
            </div>
            <div className="text-sm leading-6 text-slate-200/84">{task.auditSummary}</div>
          </div>

          <div className="mt-4 border border-cyan-400/10 bg-slate-950/28 px-4 py-3">
            <div className="mb-3 flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-300/72">
              <Paperclip className="h-4 w-4" />
              附件资料
            </div>
            <div className="grid gap-2">
              {task.attachments.map((attachment) => (
                <div
                  key={attachment.id}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border border-cyan-400/8 bg-slate-950/32 px-3 py-2"
                >
                  <FileText className="h-4 w-4 text-cyan-300/72" />
                  <div className="min-w-0">
                    <div className="truncate text-sm text-slate-100">{attachment.name}</div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      {attachment.uploader} · {attachment.uploadedAt}
                    </div>
                  </div>
                  <span className="text-xs text-cyan-200/72">{attachment.type}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function AgentPanel({
  task,
  onAdoptAgent,
}: {
  task: CollaborationTask | null
  onAdoptAgent: (agentId: string) => void
}) {
  if (!task) {
    return <EmptySelection />
  }

  return (
    <div className="grid h-full min-h-0 gap-2 overflow-y-auto pr-1 xl:grid-cols-2">
      {task.agentOutputs.map((agent) => (
        <div key={agent.id} className={`min-w-0 border px-3 py-3 ${agentToneClass[agent.tone]}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs tracking-[0.14em]">
                <Bot className="h-4 w-4 shrink-0" />
                <span className="truncate">{agent.agentName}</span>
              </div>
              <div className="mt-1 text-xs text-slate-300/64">{agent.role} · {agent.updatedAt}</div>
            </div>
            <span className="font-display text-lg leading-none tabular-nums">{agent.confidence}%</span>
          </div>

          <p className="mt-3 line-clamp-2 text-sm leading-6 text-slate-100/88">{agent.summary}</p>

          <div className="mt-3 grid gap-1.5">
            {agent.suggestions.slice(0, 3).map((suggestion) => (
              <div key={suggestion} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-xs leading-5 text-slate-200/78">
                <Check className="mt-0.5 h-3.5 w-3.5 text-current" />
                <span className="min-w-0">{suggestion}</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onAdoptAgent(agent.id)}
            disabled={agent.adopted}
            className={[
              'mt-3 inline-flex w-full items-center justify-center gap-2 border px-3 py-2 text-xs tracking-[0.12em] transition',
              agent.adopted
                ? 'cursor-not-allowed border-emerald-300/18 bg-emerald-400/10 text-emerald-100/72'
                : 'border-cyan-300/18 bg-slate-950/28 text-cyan-100 hover:border-cyan-200/38',
            ].join(' ')}
          >
            <ClipboardCheck className="h-4 w-4" />
            {agent.adopted ? '已采纳' : '采纳建议'}
          </button>
        </div>
      ))}
    </div>
  )
}

function LogPanel({ task }: { task: CollaborationTask | null }) {
  if (!task) {
    return <EmptySelection />
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto pr-1">
      <div className="relative grid gap-2">
        {task.logs.map((log) => (
          <div key={log.id} className="grid grid-cols-[86px_minmax(0,1fr)] gap-3 border border-cyan-400/10 bg-slate-950/26 px-3 py-2">
            <div className="font-display text-sm text-cyan-100 tabular-nums">{log.at}</div>
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-sm text-slate-100">{log.action}</span>
                <span className="shrink-0 text-xs text-cyan-300/58">{log.operator}</span>
              </div>
              <div className="mt-1 text-xs leading-5 text-slate-300/72">{log.detail}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function PeopleAndCommunicationPanel({
  task,
  workers,
  selectedWorkerId,
  commentText,
  onSelectWorker,
  onCommentTextChange,
  onSendComment,
  onUploadAttachment,
}: {
  task: CollaborationTask | null
  workers: CollaborationWorker[]
  selectedWorkerId: string | null
  commentText: string
  onSelectWorker: (workerId: string) => void
  onCommentTextChange: (value: string) => void
  onSendComment: () => void
  onUploadAttachment: (event: ChangeEvent<HTMLInputElement>) => void
}) {
  return (
    <div className="grid h-full min-h-0 grid-rows-[minmax(190px,0.9fr)_auto_minmax(0,1.1fr)_auto] gap-3">
      <div className="min-h-0 overflow-y-auto pr-1">
        <div className="mb-2 flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-300/72">
          <Users className="h-4 w-4" />
          协同成员
        </div>
        <div className="grid gap-2">
          {workers.map((worker) => {
            const selected = worker.id === selectedWorkerId
            const inTask = task?.assignedWorkerIds.includes(worker.id) ?? false

            return (
              <button
                key={worker.id}
                type="button"
                onClick={() => onSelectWorker(worker.id)}
                className={[
                  'grid grid-cols-[minmax(0,1fr)_auto] gap-3 border px-3 py-2 text-left transition',
                  selected
                    ? 'border-cyan-300/34 bg-cyan-300/10'
                    : 'border-cyan-400/10 bg-slate-950/26 hover:border-cyan-300/24',
                ].join(' ')}
              >
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-semibold text-slate-100">{worker.name}</span>
                    {inTask ? <span className="shrink-0 text-xs text-emerald-200/78">已参与</span> : null}
                  </div>
                  <div className="mt-1 truncate text-xs text-slate-400">
                    {worker.role} · {worker.specialty}
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden border border-cyan-400/10 bg-slate-950/60">
                    <div
                      className="h-full bg-cyan-300/72"
                      style={{ width: `${worker.loadPercent}%` }}
                    />
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <WorkerStatusBadge status={worker.status} />
                  <span className="text-xs text-slate-400">{worker.etaMinutes > 0 ? `${worker.etaMinutes} 分钟` : worker.location}</span>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      <label className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 border border-cyan-300/20 bg-cyan-400/10 px-3 text-sm tracking-[0.1em] text-cyan-100 transition hover:border-cyan-200/38">
        <UploadCloud className="h-4 w-4" />
        上传附件
        <input type="file" className="sr-only" onChange={onUploadAttachment} />
      </label>

      <div className="min-h-0 overflow-y-auto border border-cyan-400/10 bg-slate-950/24 px-3 py-3 pr-2">
        <div className="mb-3 flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-300/72">
          <MessageSquare className="h-4 w-4" />
          沟通记录
        </div>
        {!task ? (
          <div className="text-sm text-slate-300/70">选择工单后查看评论。</div>
        ) : (
          <div className="grid gap-2">
            {task.comments.map((comment) => (
              <div key={comment.id} className="border border-cyan-400/8 bg-slate-950/34 px-3 py-2">
                <div className="flex min-w-0 items-center justify-between gap-3">
                  <span className="truncate text-sm text-cyan-100">{comment.author}</span>
                  <span className="shrink-0 text-xs text-slate-400">{comment.createdAt}</span>
                </div>
                <div className="mt-0.5 text-xs text-slate-400">{comment.role}</div>
                <div className="mt-2 text-sm leading-6 text-slate-200/84">{comment.content}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <textarea
          value={commentText}
          onChange={(event) => onCommentTextChange(event.target.value)}
          disabled={!task}
          placeholder="输入协同评论或现场处理意见"
          className="h-20 min-w-0 resize-none border border-cyan-400/14 bg-slate-950/46 px-3 py-2 text-sm leading-6 text-slate-100 outline-none transition placeholder:text-slate-400/64 focus:border-cyan-300/34 disabled:opacity-50"
        />
        <button
          type="button"
          onClick={onSendComment}
          disabled={!task || !commentText.trim()}
          className="inline-flex h-20 w-11 items-center justify-center border border-cyan-300/20 bg-cyan-400/10 text-cyan-100 transition hover:border-cyan-200/38 disabled:cursor-not-allowed disabled:opacity-40"
          title="发送"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

export function CollaborationWorkspacePage() {
  const [overview, setOverview] = useState<CollaborationOverview | null>(null)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<TaskStatusFilter>('全部')
  const [query, setQuery] = useState('')
  const [commentText, setCommentText] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toastOpen, setToastOpen] = useState(false)
  const [toastTitle, setToastTitle] = useState('操作完成')
  const [toastMessage, setToastMessage] = useState('')

  useEffect(() => {
    let active = true

    getCollaborationOverview()
      .then((data) => {
        if (!active) {
          return
        }

        setOverview(data)
        setSelectedTaskId(data.tasks[0]?.id ?? null)
        setSelectedWorkerId(pickAssignableWorker(data.workers)?.id ?? null)
      })
      .catch(() => {
        if (active) {
          setError('协同作业数据加载失败，请稍后重试。')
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

  const filteredTasks = useMemo(() => {
    return filterTasks(overview?.tasks ?? [], statusFilter, query)
  }, [overview, query, statusFilter])

  const selectedTask = useMemo(() => {
    return (
      filteredTasks.find((task) => task.id === selectedTaskId) ??
      filteredTasks[0] ??
      null
    )
  }, [filteredTasks, selectedTaskId])

  const selectedWorker = useMemo(() => {
    return overview?.workers.find((worker) => worker.id === selectedWorkerId) ?? null
  }, [overview, selectedWorkerId])

  const headerSummary = useMemo(() => {
    if (!overview) {
      return undefined
    }

    return buildCollaborationSummary(overview.tasks, overview.workers)
  }, [overview])

  const metrics = useMemo(() => {
    const tasks = overview?.tasks ?? []
    const workers = overview?.workers ?? []
    const openTasks = tasks.filter((task) => !['已完成'].includes(task.status))
    const pendingDispatch = tasks.filter((task) => task.status === '待派发').length
    const pendingReview = tasks.filter((task) => task.status === '待审核').length
    const abnormal = tasks.filter((task) => task.status === '异常').length
    const inProgress = tasks.filter((task) => task.status === '进行中' || task.status === '已派发').length
    const onlineWorkers = workers.filter((worker) => worker.status !== '离线').length

    return {
      openTasks: openTasks.length,
      pendingDispatch,
      inProgress,
      pendingReview,
      abnormal,
      onlineWorkers,
      workerTotal: workers.length,
    }
  }, [overview])

  function showToast(message: string, title = '操作完成') {
    setToastTitle(title)
    setToastMessage(message)
    setToastOpen(true)
  }

  function applyTaskUpdate(
    taskId: string,
    updater: (task: CollaborationTask) => CollaborationTask,
    workerUpdater?: (workers: CollaborationWorker[]) => CollaborationWorker[],
  ) {
    setOverview((current) => {
      if (!current) {
        return current
      }

      const nextTasks = current.tasks.map((task) => (task.id === taskId ? updater(task) : task))
      const nextWorkers = workerUpdater ? workerUpdater(current.workers) : current.workers

      return {
        ...current,
        tasks: nextTasks,
        workers: nextWorkers,
        summary: buildCollaborationSummary(nextTasks, nextWorkers),
      }
    })
  }

  async function handleRefresh() {
    setLoading(true)
    setError(null)

    try {
      const data = await getCollaborationOverview()
      setOverview(data)
      setSelectedTaskId(data.tasks[0]?.id ?? null)
      setSelectedWorkerId(pickAssignableWorker(data.workers)?.id ?? null)
      setStatusFilter('全部')
      showToast('协同作业数据已刷新。', '刷新完成')
    } catch {
      setError('协同作业数据刷新失败，请稍后重试。')
    } finally {
      setLoading(false)
    }
  }

  function handleCreateTask() {
    if (!overview) {
      return
    }

    const candidate = pickAssignableWorker(overview.workers)
    const newTask: CollaborationTask = {
      id: createId('TASK'),
      code: `WO-NEW-${String(overview.tasks.length + 1).padStart(3, '0')}`,
      title: '新建现场协同作业任务',
      status: candidate ? '已派发' : '待派发',
      priority: '中',
      riskLevel: 'medium',
      source: '调度台新建',
      lineName: '220kV 鲁东I线',
      towerName: '待确认塔位',
      location: '待选择作业位置',
      ownerName: candidate?.name ?? '未指派',
      assignedWorkerIds: candidate ? [candidate.id] : [],
      progress: 5,
      dueAt: '今日 20:00',
      createdAt: formatActionTime().slice(0, 5),
      description: '调度员新建的现场协同作业任务，可继续补充作业位置、人员和审核要求。',
      reviewStatus: '未提交',
      reviewer: '待分配',
      auditSummary: '新建任务，等待现场材料回传。',
      urgeCount: 0,
      subtasks: [
        { id: createId('ST'), title: '确认作业对象和现场风险', owner: candidate?.name ?? '待分配', done: false },
        { id: createId('ST'), title: '上传现场附件并同步进度', owner: candidate?.name ?? '待分配', done: false },
        { id: createId('ST'), title: '发起审核并完成闭环', owner: '审核员', done: false },
      ],
      attachments: [],
      comments: [
        {
          id: createId('CM'),
          author: '调度台',
          role: '系统记录',
          content: '任务已创建，请补充工单信息并确认作业人员。',
          createdAt: formatActionTime().slice(0, 5),
        },
      ],
      logs: [
        {
          id: createId('LOG'),
          at: formatActionTime(),
          operator: '调度台',
          action: '新建任务',
          detail: candidate ? `任务创建并初步指派给 ${candidate.name}。` : '任务创建，等待指派作业人员。',
        },
      ],
      agentOutputs: [
        {
          id: createId('AG'),
          agentName: '调度智能体',
          role: '派发建议',
          summary: candidate ? `${candidate.name} 当前可承接该任务，建议先确认作业位置和风险等级。` : '当前无可用作业人员，建议等待在线人员或手动改派。',
          confidence: candidate ? 72 : 48,
          suggestions: ['补充作业位置', '确认截止时间', '同步审核员'],
          updatedAt: formatActionTime().slice(0, 5),
          adopted: Boolean(candidate),
          tone: 'cyan',
        },
      ],
    }

    const nextWorkers = overview.workers.map((worker) =>
      candidate && worker.id === candidate.id && worker.status === '在线'
        ? {
            ...worker,
            status: '作业中' as const,
            loadPercent: Math.min(96, worker.loadPercent + 16),
          }
        : worker,
    )
    const nextTasks = [newTask, ...overview.tasks]

    setOverview({
      ...overview,
      tasks: nextTasks,
      workers: nextWorkers,
      summary: buildCollaborationSummary(nextTasks, nextWorkers),
    })
    setSelectedTaskId(newTask.id)
    setStatusFilter('全部')
    showToast('已创建协同作业任务。')
  }

  function handleAssignWorker() {
    if (!selectedTask || !selectedWorker) {
      return
    }

    applyTaskUpdate(
      selectedTask.id,
      (task) => {
        const assignedWorkerIds = task.assignedWorkerIds.includes(selectedWorker.id)
          ? task.assignedWorkerIds
          : [...task.assignedWorkerIds, selectedWorker.id]

        const nextTask = {
          ...task,
          status: task.status === '待派发' ? '已派发' as const : task.status,
          ownerName: task.ownerName === '未指派' ? selectedWorker.name : task.ownerName,
          assignedWorkerIds,
          subtasks: task.subtasks.map((subtask) =>
            subtask.owner === '待分配' ? { ...subtask, owner: selectedWorker.name } : subtask,
          ),
        }

        return appendLog(nextTask, '指派人员', `指派 ${selectedWorker.name} 参与作业。`)
      },
      (workers) =>
        workers.map((worker) =>
          worker.id === selectedWorker.id && worker.status === '在线'
            ? {
                ...worker,
                status: '作业中',
                loadPercent: Math.min(96, worker.loadPercent + 12),
              }
            : worker,
        ),
    )
    showToast(`已指派 ${selectedWorker.name}。`)
  }

  function handleUpdateProgress() {
    if (!selectedTask) {
      return
    }

    applyTaskUpdate(selectedTask.id, (task) => {
      let updatedOne = false
      const subtasks = task.subtasks.map((subtask) => {
        if (!subtask.done && !updatedOne) {
          updatedOne = true
          return { ...subtask, done: true }
        }

        return subtask
      })
      const doneCount = subtasks.filter((subtask) => subtask.done).length
      const computedProgress = Math.max(task.progress + 12, Math.round((doneCount / Math.max(subtasks.length, 1)) * 100))
      const progress = Math.min(100, computedProgress)
      const status = progress >= 90 && task.status !== '已完成' ? '待审核' : task.status === '待派发' ? '已派发' : '进行中'
      const reviewStatus = status === '待审核' ? '待审核' : task.reviewStatus

      return appendLog(
        {
          ...task,
          progress,
          status,
          reviewStatus,
          subtasks,
          auditSummary: status === '待审核' ? '进度已达到审核条件，等待审核员复核材料。' : task.auditSummary,
        },
        '更新进度',
        `工单进度更新至 ${progress}%。`,
      )
    })
    showToast('工单进度已更新。')
  }

  function handleSubmitReview() {
    if (!selectedTask) {
      return
    }

    applyTaskUpdate(selectedTask.id, (task) =>
      appendLog(
        {
          ...task,
          status: '待审核',
          reviewStatus: '待审核',
          progress: Math.max(task.progress, 90),
          reviewer: task.reviewer === '待分配' ? '李明哲' : task.reviewer,
          auditSummary: '现场材料已提交，等待审核员确认处置结果和附件完整性。',
        },
        '发起审批',
        '作业人员材料已提交至审核台。',
      ),
    )
    showToast('已发起审批。')
  }

  function handleApprove() {
    if (!selectedTask) {
      return
    }

    applyTaskUpdate(selectedTask.id, (task) =>
      appendLog(
        {
          ...task,
          status: '已完成',
          reviewStatus: '已通过',
          progress: 100,
          subtasks: task.subtasks.map((subtask) => ({ ...subtask, done: true })),
          auditSummary: '审核通过，处置材料完整，确认闭环。',
        },
        '审核通过',
        '审核员确认材料完整并通过。',
        '审核台',
      ),
    )
    showToast('审核已通过。')
  }

  function handleReject() {
    if (!selectedTask) {
      return
    }

    applyTaskUpdate(selectedTask.id, (task) =>
      appendLog(
        {
          ...task,
          status: '异常',
          reviewStatus: '已驳回',
          auditSummary: '审核驳回：请补充现场安全确认、处置后复拍和闭环说明。',
        },
        '审核驳回',
        '材料不完整，退回现场补充。',
        '审核台',
      ),
    )
    showToast('已驳回并标记异常。', '审核驳回')
  }

  function handleConfirmComplete() {
    if (!selectedTask) {
      return
    }

    applyTaskUpdate(selectedTask.id, (task) =>
      appendLog(
        {
          ...task,
          status: '已完成',
          reviewStatus: task.reviewStatus === '已驳回' ? '已驳回' : '已通过',
          progress: 100,
          subtasks: task.subtasks.map((subtask) => ({ ...subtask, done: true })),
          auditSummary: task.reviewStatus === '已驳回' ? task.auditSummary : '调度确认完成，工单进入归档状态。',
        },
        '确认完成',
        '调度台确认工单闭环。',
      ),
    )
    showToast('工单已确认完成。')
  }

  function handleUrgeTask(taskId = selectedTask?.id ?? '') {
    if (!taskId) {
      return
    }

    applyTaskUpdate(taskId, (task) =>
      appendLog(
        {
          ...task,
          urgeCount: task.urgeCount + 1,
        },
        '催办',
        `已向 ${buildWorkerNames(task, overview?.workers ?? [])} 发送催办提醒。`,
      ),
    )
    showToast('催办提醒已发送。')
  }

  function handleToggleSubtask(subtaskId: string) {
    if (!selectedTask) {
      return
    }

    applyTaskUpdate(selectedTask.id, (task) => {
      const subtasks = task.subtasks.map((subtask) =>
        subtask.id === subtaskId ? { ...subtask, done: !subtask.done } : subtask,
      )
      const doneCount = subtasks.filter((subtask) => subtask.done).length
      const progress = Math.round((doneCount / Math.max(subtasks.length, 1)) * 100)

      return appendLog(
        {
          ...task,
          progress,
          subtasks,
          status: progress >= 90 && task.status !== '已完成' ? '待审核' : task.status,
          reviewStatus: progress >= 90 && task.reviewStatus === '未提交' ? '待审核' : task.reviewStatus,
        },
        '更新子任务',
        `子任务状态已更新，当前进度 ${progress}%。`,
      )
    })
  }

  function handleSendComment() {
    if (!selectedTask) {
      return
    }

    const content = commentText.trim()
    if (!content) {
      return
    }

    applyTaskUpdate(selectedTask.id, (task) =>
      appendLog(
        {
          ...task,
          comments: [
            {
              id: createId('CM'),
              author: '调度台',
              role: '大屏操作者',
              content,
              createdAt: formatActionTime().slice(0, 5),
            },
            ...task.comments,
          ],
        },
        '评论沟通',
        content,
      ),
    )
    setCommentText('')
    showToast('协同评论已发送。')
  }

  function handleUploadAttachment(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file || !selectedTask) {
      return
    }

    const fileType = file.type.includes('image') ? '图片' : file.type.includes('pdf') ? '文档' : '附件'

    applyTaskUpdate(selectedTask.id, (task) =>
      appendLog(
        {
          ...task,
          attachments: [
            {
              id: createId('AT'),
              name: file.name,
              type: fileType,
              uploader: '调度台',
              uploadedAt: formatActionTime().slice(0, 5),
            },
            ...task.attachments,
          ],
        },
        '上传附件',
        `上传 ${file.name}。`,
      ),
    )
    showToast(`已上传 ${file.name}。`)
  }

  function handleAdoptAgent(agentId: string) {
    if (!selectedTask) {
      return
    }

    applyTaskUpdate(selectedTask.id, (task) => {
      const agent = task.agentOutputs.find((item) => item.id === agentId)
      const agentOutputs = task.agentOutputs.map((item) =>
        item.id === agentId ? { ...item, adopted: true } : item,
      )

      return appendLog(
        {
          ...task,
          agentOutputs,
        },
        '采纳智能体建议',
        agent ? `已采纳 ${agent.agentName}：${agent.suggestions[0] ?? agent.summary}` : '已采纳智能体建议。',
      )
    })
    showToast('智能体建议已采纳。')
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
            <Loader2 className="mx-auto h-9 w-9 animate-spin text-cyan-200" />
            <div className="mt-4 font-display text-lg tracking-[0.22em] text-cyan-100">
              协同作业接入中
            </div>
            <div className="mt-3 text-sm tracking-[0.14em] text-slate-300/82">
              正在装载工单、作业人员、审核记录和智能体协同输出...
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
              协同链路异常
            </div>
            <div className="mt-3 text-sm tracking-[0.14em] text-slate-300/82">
              {error ?? '未能装载协同作业数据。'}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <main className="dashboard-shell mx-auto flex h-[100dvh] w-[calc(100vw-12px)] max-w-[2560px] flex-col gap-2 px-3 py-2 text-slate-100 xl:gap-3 xl:px-4 xl:py-3">
        <CyberHeader summary={headerSummary} />

        <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-2 xl:gap-3">
          <div className="grid grid-cols-2 overflow-hidden border border-cyan-400/12 bg-slate-950/26 backdrop-blur md:grid-cols-3 xl:grid-cols-6">
            <MetricTile
              icon={ClipboardCheck}
              label="活动协同工单"
              value={formatInteger(metrics.openTasks)}
              note="待处理任务"
            />
            <MetricTile
              icon={UserCheck}
              label="待派发"
              value={formatInteger(metrics.pendingDispatch)}
              note="需调度确认"
              tone="amber"
            />
            <MetricTile
              icon={Zap}
              label="现场作业中"
              value={formatInteger(metrics.inProgress)}
              note="含已派发"
              tone="emerald"
            />
            <MetricTile
              icon={ShieldCheck}
              label="待审核"
              value={formatInteger(metrics.pendingReview)}
              note="材料复核"
              tone="cyan"
            />
            <MetricTile
              icon={AlertTriangle}
              label="异常协同"
              value={formatInteger(metrics.abnormal)}
              note="需介入"
              tone="rose"
            />
            <MetricTile
              icon={Users}
              label="在线作业人员"
              value={`${metrics.onlineWorkers}/${metrics.workerTotal}`}
              note="可协同资源"
              tone="slate"
            />
          </div>

          <div className="grid min-h-0 grid-cols-[390px_minmax(0,1fr)_410px] gap-2 xl:grid-cols-[430px_minmax(0,1fr)_450px] xl:gap-3">
            <TechCard
              title="任务派发"
              subtitle="WORK ORDER POOL"
              contentClassName="min-h-0"
            >
              <TaskList
                tasks={filteredTasks}
                workers={overview.workers}
                selectedTaskId={selectedTask?.id ?? null}
                query={query}
                statusFilter={statusFilter}
                onQueryChange={setQuery}
                onStatusFilterChange={setStatusFilter}
                onSelectTask={setSelectedTaskId}
                onCreateTask={handleCreateTask}
                onRefresh={handleRefresh}
                onUrgeTask={handleUrgeTask}
              />
            </TechCard>

            <div className="grid min-h-0 grid-rows-[minmax(0,1.2fr)_minmax(230px,0.8fr)] gap-2 xl:gap-3">
              <TechCard
                title="当前作业协同"
                subtitle="FIELD COLLABORATION"
                contentClassName="min-h-0"
                headerAction={selectedTask ? <StatusBadge status={selectedTask.status} /> : null}
              >
                <TaskDetail
                  task={selectedTask}
                  workers={overview.workers}
                  selectedWorker={selectedWorker}
                  onAssignWorker={handleAssignWorker}
                  onUpdateProgress={handleUpdateProgress}
                  onSubmitReview={handleSubmitReview}
                  onApprove={handleApprove}
                  onReject={handleReject}
                  onConfirmComplete={handleConfirmComplete}
                  onUrge={() => handleUrgeTask()}
                  onToggleSubtask={handleToggleSubtask}
                />
              </TechCard>

              <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_minmax(320px,0.82fr)] gap-2 xl:gap-3">
                <TechCard
                  title="多智能体协同输出"
                  subtitle="智能协同助手"
                  contentClassName="min-h-0"
                  headerAction={
                    <div className="inline-flex items-center gap-2 border border-cyan-400/14 bg-slate-950/44 px-3 py-1.5 text-xs tracking-[0.14em] text-cyan-100">
                      <Bot className="h-4 w-4" />
                      {selectedTask?.agentOutputs.length ?? 0} 个建议
                    </div>
                  }
                >
                  <AgentPanel task={selectedTask} onAdoptAgent={handleAdoptAgent} />
                </TechCard>

                <TechCard
                  title="流转日志"
                  subtitle="AUDIT TRAIL"
                  contentClassName="min-h-0"
                  headerAction={
                    <div className="inline-flex items-center gap-2 border border-cyan-400/14 bg-slate-950/44 px-3 py-1.5 text-xs tracking-[0.14em] text-cyan-100">
                      <History className="h-4 w-4" />
                      {selectedTask?.logs.length ?? 0}
                    </div>
                  }
                >
                  <LogPanel task={selectedTask} />
                </TechCard>
              </div>
            </div>

            <TechCard
              title="人员与沟通"
              subtitle="CREW & COMMENTS"
              contentClassName="min-h-0"
              headerAction={
                selectedWorker ? (
                  <WorkerStatusBadge status={selectedWorker.status} />
                ) : null
              }
            >
              <PeopleAndCommunicationPanel
                task={selectedTask}
                workers={overview.workers}
                selectedWorkerId={selectedWorkerId}
                commentText={commentText}
                onSelectWorker={setSelectedWorkerId}
                onCommentTextChange={setCommentText}
                onSendComment={handleSendComment}
                onUploadAttachment={handleUploadAttachment}
              />
            </TechCard>
          </div>
        </div>
      </main>

      <ToastNotice
        open={toastOpen}
        title={toastTitle}
        message={toastMessage}
        onClose={() => setToastOpen(false)}
      />
    </>
  )
}
