import type { DashboardSummary, RiskLevel } from './types'
import { apiGet, mockApiEnabled, resolveBackendAssetUrl } from './apiClient'
import type {
  BackendHazard,
  BackendLine,
  BackendRiskLevel,
  BackendTower,
  BackendWorker,
  BackendWorkerStatus,
  BackendWorkOrder,
  BackendWorkOrderStatus,
} from './backendTypes'

export type CollaborationTaskStatus =
  | '待派发'
  | '已派发'
  | '进行中'
  | '待审核'
  | '已完成'
  | '异常'

export type CollaborationPriority = '紧急' | '高' | '中' | '低'
export type CollaborationWorkerStatus = '在线' | '作业中' | '休整' | '离线'
export type CollaborationReviewStatus = '未提交' | '待审核' | '已通过' | '已驳回'

export interface CollaborationWorker {
  id: string
  name: string
  role: string
  team: string
  specialty: string
  status: CollaborationWorkerStatus
  location: string
  etaMinutes: number
  loadPercent: number
}

export interface CollaborationAttachment {
  id: string
  name: string
  type: string
  uploader: string
  uploadedAt: string
}

export interface CollaborationComment {
  id: string
  author: string
  role: string
  content: string
  createdAt: string
}

export interface CollaborationLog {
  id: string
  at: string
  operator: string
  action: string
  detail: string
}

export interface CollaborationSubtask {
  id: string
  title: string
  owner: string
  done: boolean
}

export interface CollaborationAgentOutput {
  id: string
  agentName: string
  role: string
  summary: string
  confidence: number
  suggestions: string[]
  updatedAt: string
  adopted: boolean
  tone: 'cyan' | 'emerald' | 'amber' | 'rose'
}

export interface CollaborationTask {
  id: string
  code: string
  title: string
  status: CollaborationTaskStatus
  priority: CollaborationPriority
  riskLevel: RiskLevel
  source: string
  lineName: string
  towerName: string
  location: string
  ownerName: string
  assignedWorkerIds: string[]
  progress: number
  dueAt: string
  createdAt: string
  description: string
  reviewStatus: CollaborationReviewStatus
  reviewer: string
  auditSummary: string
  urgeCount: number
  subtasks: CollaborationSubtask[]
  attachments: CollaborationAttachment[]
  comments: CollaborationComment[]
  logs: CollaborationLog[]
  agentOutputs: CollaborationAgentOutput[]
}

export interface CollaborationOverview {
  summary: DashboardSummary
  tasks: CollaborationTask[]
  workers: CollaborationWorker[]
}

function delay(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

function clone<T>(value: T): T {
  return structuredClone(value)
}

export function buildCollaborationSummary(
  tasks: CollaborationTask[],
  workers: CollaborationWorker[],
): DashboardSummary {
  const onlineCount = workers.filter((worker) => worker.status !== '离线').length
  const activeTaskCount = tasks.filter((task) =>
    ['待派发', '已派发', '进行中', '待审核', '异常'].includes(task.status),
  ).length

  return {
    equipmentCount: tasks.length,
    safeHours: 128640,
    onlineRate: workers.length > 0 ? Number(((onlineCount / workers.length) * 100).toFixed(2)) : 100,
    activeAlerts: tasks.filter((task) => task.status === '异常' || task.riskLevel === 'high').length,
    closedOrders: tasks.filter((task) => task.status === '已完成').length,
    todayDispatches: activeTaskCount,
  }
}

const workers: CollaborationWorker[] = [
  {
    id: 'WK-001',
    name: '王海涛',
    role: '现场负责人',
    team: '东营运检一班',
    specialty: '带电巡视',
    status: '作业中',
    location: '#104 杆塔附近',
    etaMinutes: 0,
    loadPercent: 72,
  },
  {
    id: 'WK-002',
    name: '陈思远',
    role: '清障作业员',
    team: '东营运检一班',
    specialty: '线路抢修',
    status: '在线',
    location: '东营东站',
    etaMinutes: 14,
    loadPercent: 36,
  },
  {
    id: 'WK-003',
    name: '刘佳宁',
    role: '无人机手',
    team: '滨海通道巡检组',
    specialty: '无人机复拍',
    status: '作业中',
    location: '#106 杆塔附近',
    etaMinutes: 0,
    loadPercent: 64,
  },
  {
    id: 'WK-004',
    name: '赵云川',
    role: '安全监护',
    team: '滨海通道巡检组',
    specialty: '覆冰清障',
    status: '在线',
    location: '海岸通道驻点',
    etaMinutes: 21,
    loadPercent: 28,
  },
  {
    id: 'WK-005',
    name: '李明哲',
    role: '审核员',
    team: '调度审核中心',
    specialty: '工单复核',
    status: '在线',
    location: '主站审核台',
    etaMinutes: 0,
    loadPercent: 42,
  },
  {
    id: 'WK-006',
    name: '周嘉禾',
    role: '值班调度',
    team: '调度审核中心',
    specialty: '任务编排',
    status: '休整',
    location: '主站',
    etaMinutes: 0,
    loadPercent: 18,
  },
]

const tasks: CollaborationTask[] = [
  {
    id: 'TASK-104',
    code: 'WO-20260519-018',
    title: '异物悬挂隐患现场清障协同',
    status: '进行中',
    priority: '紧急',
    riskLevel: 'high',
    source: '智能预警派单',
    lineName: '220kV 鲁东I线',
    towerName: '#104 杆塔',
    location: '东营东段 · #104 杆塔',
    ownerName: '王海涛',
    assignedWorkerIds: ['WK-001', 'WK-003'],
    progress: 62,
    dueAt: '今日 18:00',
    createdAt: '14:36',
    description:
      '图像识别发现导线附近存在塑料薄膜异物，现场风速上升，需要调度现场人员完成安全确认、清障和复拍回传。',
    reviewStatus: '未提交',
    reviewer: '李明哲',
    auditSummary: '待现场复拍和安全距离记录补齐后发起审核。',
    urgeCount: 1,
    subtasks: [
      { id: 'ST-104-1', title: '到达现场并完成作业面安全确认', owner: '王海涛', done: true },
      { id: 'ST-104-2', title: '无人机近场复拍并上传影像', owner: '刘佳宁', done: true },
      { id: 'ST-104-3', title: '执行异物清障并记录前后对比', owner: '王海涛', done: false },
      { id: 'ST-104-4', title: '提交审核材料和闭环说明', owner: '王海涛', done: false },
    ],
    attachments: [
      { id: 'AT-104-1', name: '预警抓拍-异物悬挂.jpg', type: '图片', uploader: '风险智能体', uploadedAt: '14:32' },
      { id: 'AT-104-2', name: '现场复拍-安全距离.jpg', type: '图片', uploader: '刘佳宁', uploadedAt: '15:08' },
    ],
    comments: [
      { id: 'CM-104-1', author: '周嘉禾', role: '值班调度', content: '优先保障安全距离确认，清障动作完成后立即回传复拍。', createdAt: '14:42' },
      { id: 'CM-104-2', author: '王海涛', role: '现场负责人', content: '已到达塔位，风速可控，正在核对接地和作业半径。', createdAt: '15:03' },
    ],
    logs: [
      { id: 'LG-104-1', at: '14:36:20', operator: '调度智能体', action: '生成派发建议', detail: '推荐王海涛与刘佳宁协同处理，预计到场 12 分钟。' },
      { id: 'LG-104-2', at: '14:39:45', operator: '周嘉禾', action: '指派人员', detail: '指派王海涛、刘佳宁进入作业。' },
      { id: 'LG-104-3', at: '15:08:12', operator: '刘佳宁', action: '上传附件', detail: '上传现场复拍影像 1 张。' },
    ],
    agentOutputs: [
      {
        id: 'AG-104-DISPATCH',
        agentName: '调度智能体',
        role: '人员匹配',
        summary: '当前王海涛距离最近且具备带电巡视经验，刘佳宁可承担复拍确认。',
        confidence: 92,
        suggestions: ['维持双人协同', '清障完成后自动进入待审核', '若风速超过阈值则转异常'],
        updatedAt: '14:36',
        adopted: true,
        tone: 'cyan',
      },
      {
        id: 'AG-104-RISK',
        agentName: '风险智能体',
        role: '异常识别',
        summary: '异物位于导线侧上方，叠加阵风，存在闪络和异物位移风险。',
        confidence: 88,
        suggestions: ['保留处置前后影像', '复核作业半径', '完成后 24 小时内安排回访'],
        updatedAt: '15:01',
        adopted: false,
        tone: 'rose',
      },
      {
        id: 'AG-104-REVIEW',
        agentName: '审核智能体',
        role: '材料校验',
        summary: '当前缺少清障完成照片、作业安全确认单和现场负责人闭环说明。',
        confidence: 84,
        suggestions: ['补充安全确认单', '上传清障后复拍', '审核前确认工单进度大于 90%'],
        updatedAt: '15:11',
        adopted: false,
        tone: 'amber',
      },
    ],
  },
  {
    id: 'TASK-106',
    code: 'WO-20260519-011',
    title: '覆冰增厚复核与处置审核',
    status: '待审核',
    priority: '高',
    riskLevel: 'medium',
    source: '现场回传',
    lineName: '220kV 鲁东I线',
    towerName: '#106 杆塔',
    location: '海岸通道 · #106 杆塔',
    ownerName: '赵云川',
    assignedWorkerIds: ['WK-004'],
    progress: 94,
    dueAt: '今日 17:30',
    createdAt: '13:50',
    description:
      '作业人员已完成覆冰厚度复核和除冰准备说明，当前等待审核员确认材料完整性与处置建议。',
    reviewStatus: '待审核',
    reviewer: '李明哲',
    auditSummary: '影像、厚度记录和现场气象说明已齐备，建议重点复核是否需要二次复拍。',
    urgeCount: 0,
    subtasks: [
      { id: 'ST-106-1', title: '复核绝缘子串覆冰厚度', owner: '赵云川', done: true },
      { id: 'ST-106-2', title: '上传近场照片和气象记录', owner: '赵云川', done: true },
      { id: 'ST-106-3', title: '审核处置建议', owner: '李明哲', done: false },
    ],
    attachments: [
      { id: 'AT-106-1', name: '覆冰复核照片.zip', type: '压缩包', uploader: '赵云川', uploadedAt: '14:18' },
      { id: 'AT-106-2', name: '现场气象记录.xlsx', type: '表格', uploader: '赵云川', uploadedAt: '14:22' },
    ],
    comments: [
      { id: 'CM-106-1', author: '赵云川', role: '安全监护', content: '覆冰厚度低于停电处置阈值，建议保持观察。', createdAt: '14:25' },
      { id: 'CM-106-2', author: '李明哲', role: '审核员', content: '正在核对气象趋势和复拍角度。', createdAt: '14:51' },
    ],
    logs: [
      { id: 'LG-106-1', at: '13:50:07', operator: '调度台', action: '新建工单', detail: '由现场回传创建覆冰复核工单。' },
      { id: 'LG-106-2', at: '14:22:39', operator: '赵云川', action: '发起审核', detail: '提交复核材料 2 份。' },
    ],
    agentOutputs: [
      {
        id: 'AG-106-RISK',
        agentName: '风险智能体',
        role: '趋势研判',
        summary: '未来 2 小时低温和高湿条件仍存在，覆冰厚度可能缓慢增加。',
        confidence: 79,
        suggestions: ['保留观察状态', '18:00 前二次复拍', '若风速继续上升则提升优先级'],
        updatedAt: '14:40',
        adopted: false,
        tone: 'amber',
      },
      {
        id: 'AG-106-REVIEW',
        agentName: '审核智能体',
        role: '审核要点',
        summary: '材料基本齐全，缺少一张绝缘子背风侧角度照片，不影响初审但建议补传。',
        confidence: 86,
        suggestions: ['审核通过并添加观察要求', '补传背风侧照片', '同步更新下次巡检时间'],
        updatedAt: '14:52',
        adopted: false,
        tone: 'emerald',
      },
    ],
  },
  {
    id: 'TASK-103',
    code: 'WO-20260519-006',
    title: '鸟巢复发风险核查派单',
    status: '待派发',
    priority: '中',
    riskLevel: 'medium',
    source: '规则引擎预警',
    lineName: '220kV 鲁东I线',
    towerName: '#103 杆塔',
    location: '滨海联络线 · #103 杆塔',
    ownerName: '未指派',
    assignedWorkerIds: [],
    progress: 8,
    dueAt: '明日 10:00',
    createdAt: '12:56',
    description:
      '历史工单显示该塔位近 30 天存在鸟巢复发现象，需安排作业人员现场核查并回传照片。',
    reviewStatus: '未提交',
    reviewer: '待分配',
    auditSummary: '未派发，暂无审核材料。',
    urgeCount: 0,
    subtasks: [
      { id: 'ST-103-1', title: '确认可用作业人员', owner: '调度员', done: false },
      { id: 'ST-103-2', title: '现场核查鸟巢复发情况', owner: '待分配', done: false },
      { id: 'ST-103-3', title: '上传核查照片和处置建议', owner: '待分配', done: false },
    ],
    attachments: [
      { id: 'AT-103-1', name: '历史工单回放.pdf', type: '文档', uploader: '总结智能体', uploadedAt: '12:59' },
    ],
    comments: [
      { id: 'CM-103-1', author: '总结智能体', role: '协同摘要', content: '该点位 30 天内出现 2 次同类隐患，建议合并历史处置记录派发。', createdAt: '13:01' },
    ],
    logs: [
      { id: 'LG-103-1', at: '12:56:44', operator: '风险智能体', action: '创建预警', detail: '识别为鸟巢复发风险。' },
    ],
    agentOutputs: [
      {
        id: 'AG-103-DISPATCH',
        agentName: '调度智能体',
        role: '派发建议',
        summary: '陈思远当前空闲且距离 4.1 公里，适合承接现场核查。',
        confidence: 81,
        suggestions: ['指派陈思远', '携带历史处置照片', '到场后优先拍摄横担侧视角'],
        updatedAt: '13:03',
        adopted: false,
        tone: 'cyan',
      },
      {
        id: 'AG-103-SUMMARY',
        agentName: '总结智能体',
        role: '历史摘要',
        summary: '同点位鸟巢清除后缺少防复发观察记录，本次应补齐闭环说明。',
        confidence: 77,
        suggestions: ['关联历史工单', '补充防复发说明', '设置 7 天回访'],
        updatedAt: '13:05',
        adopted: false,
        tone: 'emerald',
      },
    ],
  },
  {
    id: 'TASK-107',
    code: 'WO-20260518-027',
    title: '通道树障逼近复查闭环',
    status: '已完成',
    priority: '低',
    riskLevel: 'low',
    source: '人工新建',
    lineName: '220kV 鲁东I线',
    towerName: '#107 杆塔',
    location: '东营东段 · #107 杆塔',
    ownerName: '陈思远',
    assignedWorkerIds: ['WK-002'],
    progress: 100,
    dueAt: '昨日 18:00',
    createdAt: '昨日 09:18',
    description:
      '树障复查已完成，现场回传距离满足运行要求，审核通过后归档。',
    reviewStatus: '已通过',
    reviewer: '李明哲',
    auditSummary: '处置前后对比清晰，安全距离记录完整，已确认闭环。',
    urgeCount: 0,
    subtasks: [
      { id: 'ST-107-1', title: '现场复查通道距离', owner: '陈思远', done: true },
      { id: 'ST-107-2', title: '上传闭环材料', owner: '陈思远', done: true },
      { id: 'ST-107-3', title: '审核确认完成', owner: '李明哲', done: true },
    ],
    attachments: [
      { id: 'AT-107-1', name: '树障复查闭环材料.pdf', type: '文档', uploader: '陈思远', uploadedAt: '昨日 16:40' },
    ],
    comments: [
      { id: 'CM-107-1', author: '李明哲', role: '审核员', content: '材料完整，确认闭环。', createdAt: '昨日 17:02' },
    ],
    logs: [
      { id: 'LG-107-1', at: '17:02:11', operator: '李明哲', action: '审核通过', detail: '确认树障距离满足运行要求。' },
      { id: 'LG-107-2', at: '17:08:28', operator: '调度台', action: '确认完成', detail: '工单归档。' },
    ],
    agentOutputs: [
      {
        id: 'AG-107-REVIEW',
        agentName: '审核智能体',
        role: '归档校验',
        summary: '闭环资料满足归档要求，建议同步更新台账下一次巡检日期。',
        confidence: 91,
        suggestions: ['归档完成', '更新下次巡检计划'],
        updatedAt: '昨日 17:01',
        adopted: true,
        tone: 'emerald',
      },
    ],
  },
  {
    id: 'TASK-105',
    code: 'WO-20260519-014',
    title: '杆塔通道车辆无法抵近异常协调',
    status: '异常',
    priority: '高',
    riskLevel: 'medium',
    source: '作业人员上报',
    lineName: '220kV 鲁东I线',
    towerName: '#105 杆塔',
    location: '湿地农田 · #105 杆塔',
    ownerName: '刘佳宁',
    assignedWorkerIds: ['WK-003'],
    progress: 38,
    dueAt: '今日 19:00',
    createdAt: '14:10',
    description:
      '现场道路受限，车辆无法抵近塔位，需要调度协调替代路径或改派具备徒步巡检能力的人员。',
    reviewStatus: '已驳回',
    reviewer: '李明哲',
    auditSummary: '审核驳回原因：缺少替代路径说明和现场安全评估。',
    urgeCount: 2,
    subtasks: [
      { id: 'ST-105-1', title: '确认受阻点坐标', owner: '刘佳宁', done: true },
      { id: 'ST-105-2', title: '协调替代路径', owner: '调度员', done: false },
      { id: 'ST-105-3', title: '补充安全评估后重新提交', owner: '刘佳宁', done: false },
    ],
    attachments: [
      { id: 'AT-105-1', name: '道路受阻照片.jpg', type: '图片', uploader: '刘佳宁', uploadedAt: '14:21' },
    ],
    comments: [
      { id: 'CM-105-1', author: '刘佳宁', role: '无人机手', content: '车辆无法通过，建议改从北侧小路徒步进入。', createdAt: '14:24' },
      { id: 'CM-105-2', author: '李明哲', role: '审核员', content: '请补充替代路径安全评估后重新提交。', createdAt: '14:47' },
    ],
    logs: [
      { id: 'LG-105-1', at: '14:21:05', operator: '刘佳宁', action: '标记异常', detail: '上报道路受阻，无法按原计划抵近。' },
      { id: 'LG-105-2', at: '14:47:31', operator: '李明哲', action: '审核驳回', detail: '缺少替代路径安全评估。' },
    ],
    agentOutputs: [
      {
        id: 'AG-105-DISPATCH',
        agentName: '调度智能体',
        role: '改派建议',
        summary: '建议增派陈思远协助徒步巡检，并将无人机复拍作为主核查手段。',
        confidence: 83,
        suggestions: ['增派陈思远', '补充替代路线', '重新提交审核'],
        updatedAt: '14:50',
        adopted: false,
        tone: 'amber',
      },
      {
        id: 'AG-105-RISK',
        agentName: '风险智能体',
        role: '现场风险',
        summary: '湿地通道近期降雨后承载不足，车辆进入存在陷车风险。',
        confidence: 87,
        suggestions: ['禁止车辆强行进入', '改用徒步或无人机复查', '记录受阻点坐标'],
        updatedAt: '14:52',
        adopted: true,
        tone: 'rose',
      },
    ],
  },
]

interface BackendCollaborationData {
  lines: BackendLine[]
  towers: BackendTower[]
  hazards: BackendHazard[]
  workers: BackendWorker[]
  workOrders: BackendWorkOrder[]
}

const statusOrder: Record<CollaborationTaskStatus, number> = {
  异常: 0,
  待派发: 1,
  已派发: 2,
  进行中: 3,
  待审核: 4,
  已完成: 5,
}

function formatShortTime(value: string | null | undefined) {
  if (!value) {
    return '待同步'
  }

  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) {
    return value
  }

  const now = new Date()
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()

  const time = date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

  if (isSameDay) {
    return time
  }

  return `${date.getMonth() + 1}/${date.getDate()} ${time}`
}

function readString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : ''
}

function readStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []
}

function mapRiskLevel(value: BackendRiskLevel | null | undefined): RiskLevel {
  if (value === 'low') {
    return 'low'
  }

  if (value === 'medium') {
    return 'medium'
  }

  return 'high'
}

function mapPriority(value: BackendRiskLevel | null | undefined): CollaborationPriority {
  if (value === 'critical') {
    return '紧急'
  }

  if (value === 'high') {
    return '高'
  }

  if (value === 'low') {
    return '低'
  }

  return '中'
}

function mapWorkerStatus(status: BackendWorkerStatus): CollaborationWorkerStatus {
  if (status === 'idle') {
    return '在线'
  }

  if (status === 'busy') {
    return '作业中'
  }

  if (status === 'rest') {
    return '休整'
  }

  return '离线'
}

function mapTaskStatus(
  status: BackendWorkOrderStatus,
  assignedWorkerId: string | null,
): CollaborationTaskStatus {
  if (status === 'cancelled') {
    return '异常'
  }

  if (status === 'closed') {
    return '已完成'
  }

  if (status === 'pending_review') {
    return '待审核'
  }

  if (status === 'in_progress' || status === 'reopened') {
    return '进行中'
  }

  return assignedWorkerId ? '已派发' : '待派发'
}

function mapReviewStatus(status: BackendWorkOrderStatus): CollaborationReviewStatus {
  if (status === 'closed') {
    return '已通过'
  }

  if (status === 'pending_review') {
    return '待审核'
  }

  if (status === 'reopened' || status === 'cancelled') {
    return '已驳回'
  }

  return '未提交'
}

function getProgress(status: CollaborationTaskStatus) {
  if (status === '已完成') {
    return 100
  }

  if (status === '待审核') {
    return 92
  }

  if (status === '进行中') {
    return 58
  }

  if (status === '已派发') {
    return 24
  }

  if (status === '异常') {
    return 38
  }

  return 8
}

function buildWorkerLoad(workerId: string, workOrders: BackendWorkOrder[]) {
  const activeCount = workOrders.filter(
    (order) =>
      order.assigned_worker_id === workerId &&
      !['closed', 'cancelled'].includes(order.status),
  ).length

  return Math.min(96, 18 + activeCount * 18)
}

function mapBackendWorker(worker: BackendWorker, workOrders: BackendWorkOrder[]): CollaborationWorker {
  const location = readString(worker.team_name) || readString(worker.role_label) || '现场位置待同步'

  return {
    id: worker.id,
    name: worker.name,
    role: readString(worker.role_label) || '现场作业员',
    team: readString(worker.team_name) || '未分组',
    specialty: readString(worker.specialty) || readString(worker.role_label) || '综合运维',
    status: mapWorkerStatus(worker.status),
    location,
    etaMinutes: worker.status === 'idle' ? 12 : 0,
    loadPercent: buildWorkerLoad(worker.id, workOrders),
  }
}

function buildAgentOutputs(order: BackendWorkOrder): CollaborationAgentOutput[] {
  const reasoning = order.agent_reasoning ?? {}
  const dispatch = order.dispatch_context ?? {}
  const outputs: CollaborationAgentOutput[] = []

  const riskSummary =
    readString(reasoning.agent_a_risk_analysis) ||
    readString(reasoning.risk_reason) ||
    readString(reasoning.diagnosis)
  if (riskSummary) {
    outputs.push({
      id: `${order.id}-risk`,
      agentName: '风险智能体',
      role: '风险研判',
      summary: riskSummary,
      confidence: 86,
      suggestions: readStringArray(reasoning.risk_factors).slice(0, 3),
      updatedAt: formatShortTime(order.updated_at),
      adopted: true,
      tone: order.final_risk_level === 'critical' || order.final_risk_level === 'high' ? 'rose' : 'amber',
    })
  }

  const adviceSummary = readString(reasoning.agent_b_advice) || readString(reasoning.summary)
  if (adviceSummary) {
    outputs.push({
      id: `${order.id}-advice`,
      agentName: '处置智能体',
      role: '处置建议',
      summary: adviceSummary,
      confidence: 82,
      suggestions: [
        ...readStringArray(reasoning.tools_required),
        ...readStringArray(reasoning.precautions),
      ].slice(0, 3),
      updatedAt: formatShortTime(order.updated_at),
      adopted: false,
      tone: 'emerald',
    })
  }

  const dispatchReason = readString(dispatch.dispatch_reason) || readString(dispatch.reason)
  if (dispatchReason) {
    outputs.push({
      id: `${order.id}-dispatch`,
      agentName: '调度智能体',
      role: '派发建议',
      summary: dispatchReason,
      confidence: 80,
      suggestions: ['同步现场人员', '确认截止时间', '跟踪闭环材料'],
      updatedAt: formatShortTime(order.dispatched_at ?? order.created_at),
      adopted: Boolean(order.assigned_worker_id),
      tone: 'cyan',
    })
  }

  return outputs
}

function buildBackendTask(
  order: BackendWorkOrder,
  context: {
    hazards: Map<string, BackendHazard>
    towers: Map<string, BackendTower>
    lines: Map<string, BackendLine>
    workers: Map<string, BackendWorker>
  },
): CollaborationTask {
  const hazard = context.hazards.get(order.hazard_id)
  const tower = hazard?.tower_id ? context.towers.get(hazard.tower_id) : undefined
  const line = tower?.line_id ? context.lines.get(tower.line_id) : undefined
  const worker = order.assigned_worker_id ? context.workers.get(order.assigned_worker_id) : undefined
  const status = mapTaskStatus(order.status, order.assigned_worker_id)
  const riskLevel = mapRiskLevel(hazard?.risk_level ?? order.final_risk_level)
  const imageUrl = resolveBackendAssetUrl(hazard?.primary_image_url)
  const location =
    readString(order.location_text) ||
    readString(tower?.tower_name) ||
    readString(tower?.tower_code) ||
    '现场位置待同步'
  const title =
    readString(order.title) ||
    readString(hazard?.title) ||
    `${readString(hazard?.hazard_type) || '现场隐患'}处置任务`

  return {
    id: order.id,
    code: order.work_order_code ?? order.id.slice(0, 8),
    title,
    status,
    priority: mapPriority(hazard?.risk_level ?? order.final_risk_level),
    riskLevel,
    source: hazard?.source === 'edge_detection' ? '移动端上报' : '后端工单',
    lineName: readString(line?.line_name) || '线路待同步',
    towerName: readString(tower?.tower_name) || readString(tower?.tower_code) || '塔位待同步',
    location,
    ownerName: worker?.name ?? '未指派',
    assignedWorkerIds: order.assigned_worker_id ? [order.assigned_worker_id] : [],
    progress: getProgress(status),
    dueAt: formatShortTime(order.due_at ?? order.dispatched_at ?? order.created_at),
    createdAt: formatShortTime(order.created_at),
    description: order.summary || hazard?.description || '等待补充工单说明。',
    reviewStatus: mapReviewStatus(order.status),
    reviewer: '审核智能体',
    auditSummary:
      order.status === 'pending_review'
        ? '现场反馈已提交，等待智能体复核闭环材料。'
        : order.status === 'closed'
          ? '智能体复核通过，工单已闭环。'
          : '等待现场回传处置材料。',
    urgeCount: order.final_risk_level === 'critical' ? 2 : order.final_risk_level === 'high' ? 1 : 0,
    subtasks: [
      { id: `${order.id}-st-1`, title: '确认现场风险与安全距离', owner: worker?.name ?? '待分配', done: status !== '待派发' },
      { id: `${order.id}-st-2`, title: '执行处置并上传前后对比', owner: worker?.name ?? '待分配', done: ['待审核', '已完成'].includes(status) },
      { id: `${order.id}-st-3`, title: '审核确认并归档闭环', owner: '审核智能体', done: status === '已完成' },
    ],
    attachments: imageUrl
      ? [
          {
            id: `${order.id}-image`,
            name: '隐患主图',
            type: '图片',
            uploader: '移动端',
            uploadedAt: formatShortTime(hazard?.created_at),
          },
        ]
      : [],
    comments: [
      {
        id: `${order.id}-comment`,
        author: '系统',
        role: '工单同步',
        content: `已从后端同步工单状态：${status}。`,
        createdAt: formatShortTime(order.updated_at),
      },
    ],
    logs: [
      {
        id: `${order.id}-log-created`,
        at: formatShortTime(order.created_at),
        operator: '后端工单',
        action: '创建工单',
        detail: order.assigned_worker_id ? `已指派给 ${worker?.name ?? '现场人员'}。` : '工单待指派。',
      },
    ],
    agentOutputs: buildAgentOutputs(order),
  }
}

async function fetchBackendCollaborationData(): Promise<BackendCollaborationData> {
  const [lines, towers, hazards, workers, workOrders] = await Promise.all([
    apiGet<BackendLine[]>('/lines?limit=200'),
    apiGet<BackendTower[]>('/towers?limit=200'),
    apiGet<BackendHazard[]>('/hazards?limit=200'),
    apiGet<BackendWorker[]>('/workers?limit=200'),
    apiGet<BackendWorkOrder[]>('/work-orders?limit=200'),
  ])

  return { lines, towers, hazards, workers, workOrders }
}

function buildBackendCollaborationOverview(data: BackendCollaborationData): CollaborationOverview {
  const context = {
    hazards: new Map(data.hazards.map((hazard) => [hazard.id, hazard])),
    towers: new Map(data.towers.map((tower) => [tower.id, tower])),
    lines: new Map(data.lines.map((line) => [line.id, line])),
    workers: new Map(data.workers.map((worker) => [worker.id, worker])),
  }
  const backendWorkers = data.workers.map((worker) => mapBackendWorker(worker, data.workOrders))
  const backendTasks = data.workOrders
    .map((order) => buildBackendTask(order, context))
    .sort((left, right) => {
      const statusDelta = statusOrder[left.status] - statusOrder[right.status]
      if (statusDelta !== 0) {
        return statusDelta
      }

      return right.createdAt.localeCompare(left.createdAt)
    })

  return {
    summary: buildCollaborationSummary(backendTasks, backendWorkers),
    tasks: backendTasks,
    workers: backendWorkers,
  }
}

const collaborationOverview: CollaborationOverview = {
  summary: buildCollaborationSummary(tasks, workers),
  tasks,
  workers,
}

export async function getCollaborationOverview(): Promise<CollaborationOverview> {
  if (!mockApiEnabled) {
    return buildBackendCollaborationOverview(await fetchBackendCollaborationData())
  }

  await delay(260)
  return clone(collaborationOverview)
}
