import { useEffect, useMemo, useState, type ReactNode, type SyntheticEvent } from 'react'
import {
  Activity,
  Bot,
  Camera,
  CircleAlert,
  CloudDrizzle,
  Download,
  FileText,
  Gauge,
  ImageIcon,
  LocateFixed,
  RadioTower,
  ScanLine,
  Thermometer,
  Wind,
} from 'lucide-react'

import { CyberHeader } from '../features/dashboard/components/CyberHeader'
import {
  getBackendDashboardOverview,
  getBackendTowerDetail,
} from '../services/dashboardService'
import type {
  AlertAgentOutput,
  AlertFactor,
  AlertRecord,
  DashboardOverview,
  RiskLevel,
  TowerDetail,
  TowerNode,
  WeatherSnapshot,
} from '../services/types'

const riskWeight: Record<RiskLevel, number> = {
  high: 3,
  medium: 2,
  low: 1,
}

const riskView: Record<
  RiskLevel,
  {
    label: string
    className: string
    dotClassName: string
    wordColor: string
  }
> = {
  high: {
    label: '高危',
    className: 'border-rose-400/35 bg-rose-500/12 text-rose-100',
    dotClassName: 'bg-rose-400 shadow-[0_0_16px_rgba(255,93,115,0.86)]',
    wordColor: '#b91c1c',
  },
  medium: {
    label: '中危',
    className: 'border-amber-300/32 bg-amber-400/12 text-amber-100',
    dotClassName: 'bg-amber-300 shadow-[0_0_16px_rgba(255,183,74,0.74)]',
    wordColor: '#b45309',
  },
  low: {
    label: '低危',
    className: 'border-emerald-300/28 bg-emerald-400/10 text-emerald-100',
    dotClassName: 'bg-emerald-300 shadow-[0_0_16px_rgba(73,240,165,0.72)]',
    wordColor: '#047857',
  },
}

const factorToneClass: Record<NonNullable<AlertFactor['tone']>, string> = {
  danger: 'border-rose-400/28 bg-rose-500/10 text-rose-100',
  warning: 'border-amber-300/26 bg-amber-400/10 text-amber-100',
  success: 'border-emerald-300/22 bg-emerald-400/10 text-emerald-100',
  info: 'border-cyan-400/16 bg-cyan-400/8 text-cyan-100',
}

function pickDefaultAlert(alerts: AlertRecord[]) {
  return [...alerts].sort((left, right) => {
    const riskDelta = riskWeight[right.riskLevel] - riskWeight[left.riskLevel]
    if (riskDelta !== 0) {
      return riskDelta
    }

    return right.timestamp.localeCompare(left.timestamp)
  })[0]
}

function getTowerLabel(tower: TowerNode) {
  return tower.name.replace(' 杆塔', '')
}

function getWeatherSnapshot(
  alert: AlertRecord | null,
  towerDetail: TowerDetail | null,
): WeatherSnapshot | null {
  return alert?.weatherSnapshot ?? towerDetail?.weather ?? null
}

function buildFallbackFactors(weather: WeatherSnapshot | null): AlertFactor[] {
  if (!weather) {
    return [
      { label: '天气', value: '--', tone: 'info' },
      { label: '温度', value: '--', tone: 'info' },
      { label: '湿度', value: '--', tone: 'info' },
      { label: '风速', value: '--', tone: 'info' },
    ]
  }

  return [
    { label: '天气', value: weather.weatherLabel, tone: weather.warningLabel ? 'warning' : 'info' },
    { label: '温度', value: `${weather.temperatureC}°C`, tone: 'info' },
    {
      label: '湿度',
      value: `${weather.humidity}%`,
      tone: weather.humidity >= 85 ? 'warning' : 'info',
    },
    {
      label: '风速',
      value: `${weather.windSpeed} 米/秒`,
      tone: weather.windSpeed >= 11 ? 'danger' : weather.windSpeed >= 8 ? 'warning' : 'success',
    },
  ]
}

function escapeHtml(value: string | number | undefined | null) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function sanitizeFileName(value: string) {
  return value.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, '')
}

function handleAlertImageError(
  event: SyntheticEvent<HTMLImageElement>,
  fallbackUrl?: string,
) {
  if (!fallbackUrl || event.currentTarget.src.endsWith(fallbackUrl)) {
    return
  }

  event.currentTarget.src = fallbackUrl
}

function resolveBrowserUrl(value: string) {
  if (/^(data:|blob:|https?:)/.test(value)) {
    return value
  }

  return new URL(value, window.location.origin).href
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('图片读取失败'))
    reader.readAsDataURL(blob)
  })
}

async function fetchImageAsDataUrl(imageUrl: string) {
  if (imageUrl.startsWith('data:')) {
    return imageUrl
  }

  const response = await fetch(resolveBrowserUrl(imageUrl))
  if (!response.ok) {
    throw new Error(`图片加载失败：${response.status}`)
  }

  return blobToDataUrl(await response.blob())
}

async function resolveReportImageSource(alert: AlertRecord) {
  const candidates = [alert.imageUrl, alert.imageFallbackUrl].filter(
    (value): value is string => Boolean(value),
  )

  for (const candidate of candidates) {
    try {
      return await fetchImageAsDataUrl(candidate)
    } catch {
      // Try the next candidate so Word export mirrors the blackboard fallback behavior.
    }
  }

  return ''
}

function extensionFromMimeType(mimeType: string) {
  if (mimeType.includes('png')) {
    return 'png'
  }

  if (mimeType.includes('gif')) {
    return 'gif'
  }

  if (mimeType.includes('webp')) {
    return 'webp'
  }

  return 'jpg'
}

function parseBase64Image(dataUrl: string) {
  const match = dataUrl.match(/^data:([^;,]+);base64,(.+)$/)
  if (!match) {
    return null
  }

  const mimeType = match[1]
  return {
    base64: match[2].replace(/\s/g, ''),
    contentId: 'alert-image',
    fileName: `alert-image.${extensionFromMimeType(mimeType)}`,
    mimeType,
  }
}

function foldBase64(value: string) {
  return value.replace(/(.{76})/g, '$1\r\n')
}

function buildWordMimeDocument(
  html: string,
  imageAsset: ReturnType<typeof parseBase64Image>,
) {
  if (!imageAsset) {
    return `\ufeff${html}`
  }

  const boundary = `----=_PMSYSTEM_ALERT_${Date.now().toString(16)}`

  return [
    'MIME-Version: 1.0',
    `Content-Type: multipart/related; boundary="${boundary}"; type="text/html"`,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="utf-8"',
    'Content-Transfer-Encoding: 8bit',
    'Content-Location: report.html',
    '',
    html,
    '',
    `--${boundary}`,
    `Content-Type: ${imageAsset.mimeType}`,
    'Content-Transfer-Encoding: base64',
    `Content-Location: ${imageAsset.fileName}`,
    `Content-ID: <${imageAsset.contentId}>`,
    '',
    foldBase64(imageAsset.base64),
    '',
    `--${boundary}--`,
    '',
  ].join('\r\n')
}

function buildWordReport(
  alert: AlertRecord,
  tower: TowerNode | null,
  weather: WeatherSnapshot | null,
  factors: AlertFactor[],
  reportImageSrc: string,
) {
  const risk = riskView[alert.riskLevel]
  const baseRows = [
    ['预警编号', alert.id],
    ['风险等级', risk.label],
    ['预警标题', alert.title],
    ['塔台位置', tower ? `${tower.lineName} / ${tower.name}` : alert.location],
    ['告警来源', alert.source ?? '在线监测链路'],
    ['发现时间', alert.timestamp],
    ['影响范围', alert.affectedRange ?? '待研判'],
    ['模型置信度', alert.confidence === undefined ? '--' : `${alert.confidence}%`],
    ['诊断摘要', alert.diagnosis],
  ]
  const weatherRows = weather
    ? [
        ['天气', weather.weatherLabel],
        ['气象预警', weather.warningLabel ?? '无'],
        ['温度', `${weather.temperatureC}°C`],
        ['湿度', `${weather.humidity}%`],
        ['风速', `${weather.windSpeed} 米/秒`],
        ['风向', weather.windDirection],
      ]
    : [['天气', '暂无气象快照']]
  const factorRows = factors.map((item) => [item.label, item.value])
  const agentRows = (alert.agentOutputs ?? []).map(
    (agent) => `
      <tr>
        <td>${escapeHtml(agent.agentName)}<br/><span>${escapeHtml(agent.role)}</span></td>
        <td>${escapeHtml(agent.status)}<br/>${escapeHtml(agent.confidence)}%</td>
        <td>${escapeHtml(agent.conclusion)}</td>
        <td>${escapeHtml(agent.recommendation)}</td>
        <td>${escapeHtml(agent.evidence.join('；'))}</td>
        <td>${escapeHtml(agent.updatedAt)}</td>
      </tr>
    `,
  )

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(alert.title)}预警研判报告</title>
    <style>
      body { font-family: "Microsoft YaHei", Arial, sans-serif; color: #111827; line-height: 1.55; }
      h1 { color: #0f172a; font-size: 24px; margin: 0 0 12px; }
      h2 { color: #0f172a; font-size: 16px; margin: 22px 0 8px; border-left: 4px solid #0ea5e9; padding-left: 8px; }
      .meta { color: #475569; margin-bottom: 16px; }
      .risk { color: ${risk.wordColor}; font-weight: 700; }
      table { width: 100%; border-collapse: collapse; margin: 8px 0 14px; table-layout: fixed; }
      th, td { border: 1px solid #cbd5e1; padding: 8px 10px; vertical-align: top; word-break: break-word; }
      th { background: #e2f3fb; color: #0f172a; text-align: left; }
      td:first-child { width: 120px; font-weight: 700; color: #334155; }
      td span { color: #64748b; font-size: 12px; }
      img { max-width: 100%; border: 1px solid #cbd5e1; margin: 6px 0 12px; }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(alert.title)}预警研判报告</h1>
    <div class="meta">导出时间：${escapeHtml(new Date().toLocaleString('zh-CN'))} / 风险等级：<span class="risk">${escapeHtml(risk.label)}</span></div>
    <h2>预警图片</h2>
    ${
      reportImageSrc
        ? `<img src="${escapeHtml(reportImageSrc)}" alt="${escapeHtml(alert.title)}" />`
        : '<div class="meta">预警图片未能读取，请在系统黑板中查看原始影像。</div>'
    }
    <h2>预警基础信息</h2>
    <table>${baseRows
      .map((row) => `<tr><td>${escapeHtml(row[0])}</td><td>${escapeHtml(row[1])}</td></tr>`)
      .join('')}</table>
    <h2>天气与环境因素</h2>
    <table>${weatherRows
      .map((row) => `<tr><td>${escapeHtml(row[0])}</td><td>${escapeHtml(row[1])}</td></tr>`)
      .join('')}</table>
    <h2>融合风险因素</h2>
    <table>${factorRows
      .map((row) => `<tr><td>${escapeHtml(row[0])}</td><td>${escapeHtml(row[1])}</td></tr>`)
      .join('')}</table>
    <h2>智能体输出表单</h2>
    <table>
      <tr><th>智能体</th><th>状态/置信度</th><th>结论</th><th>建议</th><th>证据</th><th>更新时间</th></tr>
      ${agentRows.join('') || '<tr><td colspan="6">暂无智能体输出。</td></tr>'}
    </table>
  </body>
</html>`
}

async function downloadWordReport(
  alert: AlertRecord,
  tower: TowerNode | null,
  weather: WeatherSnapshot | null,
  factors: AlertFactor[],
) {
  const reportImageSrc = await resolveReportImageSource(alert)
  const imageAsset = parseBase64Image(reportImageSrc)
  const imageSrc = imageAsset?.fileName ?? reportImageSrc
  const html = buildWordReport(alert, tower, weather, factors, imageSrc)
  const wordDocument = buildWordMimeDocument(html, imageAsset)
  const blob = new Blob([wordDocument], { type: 'application/msword;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${sanitizeFileName(alert.title)}-${sanitizeFileName(alert.id)}-预警研判报告.doc`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function AlertIntelligencePage() {
  const [overview, setOverview] = useState<DashboardOverview | null>(null)
  const [selectedTowerId, setSelectedTowerId] = useState<string | null>(null)
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null)
  const [towerDetail, setTowerDetail] = useState<TowerDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isExporting, setIsExporting] = useState(false)

  useEffect(() => {
    let active = true

    getBackendDashboardOverview()
      .then((data) => {
        if (!active) {
          return
        }

        const defaultAlert = pickDefaultAlert(data.alerts)
        setOverview(data)
        setSelectedTowerId(defaultAlert?.towerId ?? data.towers[0]?.id ?? null)
        setSelectedAlertId(defaultAlert?.id ?? null)
      })
      .catch(() => {
        if (active) {
          setError('智能预警数据加载失败，请稍后重试。')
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
    const timer = window.setInterval(() => {
      getBackendDashboardOverview()
        .then((data) => {
          setOverview(data)
          setSelectedTowerId((current) => current ?? pickDefaultAlert(data.alerts)?.towerId ?? data.towers[0]?.id ?? null)
          setSelectedAlertId((current) =>
            current && data.alerts.some((alert) => alert.id === current)
              ? current
              : pickDefaultAlert(data.alerts)?.id ?? null,
          )
        })
        .catch(() => undefined)
    }, 5000)

    return () => {
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (!selectedTowerId) {
      return
    }

    let active = true
    getBackendTowerDetail(selectedTowerId)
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
  }, [selectedTowerId])

  const selectedTower = useMemo(() => {
    return overview?.towers.find((tower) => tower.id === selectedTowerId) ?? null
  }, [overview, selectedTowerId])

  const towerAlerts = useMemo(() => {
    if (!overview || !selectedTowerId) {
      return []
    }

    return overview.alerts.filter((alert) => alert.towerId === selectedTowerId)
  }, [overview, selectedTowerId])

  const selectedAlert = useMemo(() => {
    const scopedAlert = towerAlerts.find((alert) => alert.id === selectedAlertId)
    return scopedAlert ?? pickDefaultAlert(towerAlerts) ?? null
  }, [selectedAlertId, towerAlerts])

  const weather = getWeatherSnapshot(selectedAlert, towerDetail)
  const factors = selectedAlert?.environmentFactors?.length
    ? selectedAlert.environmentFactors
    : buildFallbackFactors(weather)

  function handleTowerSelect(towerId: string) {
    if (!overview) {
      return
    }

    const nextAlert = pickDefaultAlert(overview.alerts.filter((alert) => alert.towerId === towerId))
    setSelectedTowerId(towerId)
    setSelectedAlertId(nextAlert?.id ?? null)
  }

  async function handleExport() {
    if (!selectedAlert) {
      return
    }

    setIsExporting(true)
    try {
      await downloadWordReport(selectedAlert, selectedTower, weather, factors)
    } finally {
      setIsExporting(false)
    }
  }

  if (loading) {
    return <PageState title="智能预警装载中" message="正在接入塔台、摄像头占位、天气因子和智能体研判输出..." />
  }

  if (error || !overview) {
    return (
      <PageState
        title="智能预警链路异常"
        message={error ?? '未能装载智能预警数据。'}
        danger
      />
    )
  }

  return (
    <main className="dashboard-shell mx-auto flex h-[100dvh] w-[calc(100vw-12px)] max-w-[2560px] flex-col gap-2 px-3 py-2 text-slate-100 xl:gap-3 xl:px-4 xl:py-3">
      <CyberHeader summary={overview.summary} />

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 lg:grid-cols-[112px_minmax(0,1fr)] xl:grid-cols-[128px_minmax(0,1fr)] xl:gap-3">
        <TowerSelector
          towers={overview.towers}
          alerts={overview.alerts}
          selectedTowerId={selectedTowerId}
          onSelectTower={handleTowerSelect}
        />

        <div className="grid min-h-0 grid-rows-[minmax(188px,0.32fr)_minmax(0,0.68fr)] gap-2 xl:grid-rows-[minmax(214px,0.31fr)_minmax(0,0.69fr)] xl:gap-3">
          <CameraPlaceholder
            selectedTower={selectedTower}
            selectedAlert={selectedAlert}
            weather={weather}
          />

          <AlertBlackboard
            selectedTower={selectedTower}
            selectedAlert={selectedAlert}
            selectedAlertId={selectedAlertId}
            towerAlerts={towerAlerts}
            weather={weather}
            factors={factors}
            onSelectAlert={setSelectedAlertId}
            onExport={handleExport}
            isExporting={isExporting}
          />
        </div>
      </div>
    </main>
  )
}

interface PageStateProps {
  title: string
  message: string
  danger?: boolean
}

function PageState({ title, message, danger }: PageStateProps) {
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
          <div
            className={[
              'font-display text-lg tracking-[0.18em]',
              danger ? 'text-rose-200' : 'text-cyan-100',
            ].join(' ')}
          >
            {title}
          </div>
          <div className="mt-3 text-sm tracking-[0.12em] text-slate-300/82">
            {message}
          </div>
        </div>
      </div>
    </div>
  )
}

interface TowerSelectorProps {
  towers: TowerNode[]
  alerts: AlertRecord[]
  selectedTowerId: string | null
  onSelectTower: (towerId: string) => void
}

function TowerSelector({
  towers,
  alerts,
  selectedTowerId,
  onSelectTower,
}: TowerSelectorProps) {
  return (
    <aside className="tech-card flex min-h-0 flex-col p-2 text-slate-100 xl:p-3">
      <div className="panel-corners">
        <span />
        <span />
        <span />
        <span />
      </div>
      <div className="relative z-[1] mb-2 flex items-center justify-between gap-2 lg:flex-col lg:items-stretch">
        <div className="flex items-center gap-1.5 text-[11px] tracking-[0.16em] text-cyan-300/78 lg:justify-center">
          <RadioTower className="h-3.5 w-3.5" />
          塔台
        </div>
        <span className="rounded-full border border-cyan-400/16 px-2 py-0.5 text-center text-[11px] text-cyan-100/78">
          {alerts.length} 警
        </span>
      </div>

      <div className="relative z-[1] flex min-h-0 gap-2 overflow-auto pb-1 lg:flex-col lg:pb-0 lg:pr-1">
        {towers.map((tower) => {
          const towerAlerts = alerts.filter((alert) => alert.towerId === tower.id)
          const topAlert = pickDefaultAlert(towerAlerts)
          const risk = riskView[topAlert?.riskLevel ?? tower.riskLevel]
          const active = tower.id === selectedTowerId

          return (
            <button
              key={tower.id}
              type="button"
              title={`${tower.lineName} / ${tower.name}`}
              onClick={() => onSelectTower(tower.id)}
              className={[
                'flex min-w-[86px] items-center gap-2 border px-2.5 py-2 text-left transition lg:min-w-0 lg:flex-col lg:items-stretch lg:gap-1.5 lg:px-2 lg:py-2.5',
                active
                  ? 'border-cyan-300/42 bg-cyan-300/12 shadow-[0_0_18px_rgba(20,184,166,0.15)]'
                  : 'border-cyan-400/12 bg-slate-950/45 hover:border-cyan-300/30 hover:bg-slate-900/70',
              ].join(' ')}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={['h-2.5 w-2.5 shrink-0 rounded-full', risk.dotClassName].join(' ')} />
                <span className="text-[11px] text-slate-300/78">
                  {towerAlerts.length ? `${towerAlerts.length}` : '0'}
                </span>
              </div>
              <div className="min-w-0">
                <div className="truncate font-display text-sm tracking-[0.08em] text-cyan-100">
                  {getTowerLabel(tower)}
                </div>
                <div className="mt-0.5 truncate text-[11px] text-slate-400/78">
                  {risk.label}
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </aside>
  )
}

interface CameraPlaceholderProps {
  selectedTower: TowerNode | null
  selectedAlert: AlertRecord | null
  weather: WeatherSnapshot | null
}

function CameraPlaceholder({
  selectedTower,
  selectedAlert,
  weather,
}: CameraPlaceholderProps) {
  const towerName = selectedTower?.name ?? '未选中塔台'
  const cameraFeeds = [
    { id: 'CAM-A', label: '主视角', status: selectedAlert ? '事件锁定' : '待机巡航' },
    { id: 'CAM-B', label: '横担侧', status: 'RTSP 占位' },
    { id: 'CAM-C', label: '导线侧', status: '边缘节点占位' },
  ]

  return (
    <section className="tech-card flex min-h-0 flex-col p-4 xl:p-5">
      <div className="panel-corners">
        <span />
        <span />
        <span />
        <span />
      </div>
      <header className="relative z-[1] mb-3 flex items-center justify-between gap-4">
        <div>
          <div className="font-display text-xs tracking-[0.2em] text-cyan-300/80">
            LIVE CAMERA
          </div>
          <h2 className="glow-text mt-1 font-display text-lg tracking-[0.16em] text-cyan-100 xl:text-xl">
            摄像头实时影像
          </h2>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1 text-xs tracking-[0.14em] text-emerald-100">
          <Activity className="h-3.5 w-3.5" />
          {towerName}
        </div>
      </header>

      <div className="relative z-[1] grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(230px,0.46fr)] gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(292px,0.42fr)] xl:gap-4">
        <div className="relative min-h-0 overflow-hidden border border-cyan-400/16 bg-black">
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(13,148,136,0.08)_1px,transparent_1px),linear-gradient(rgba(13,148,136,0.08)_1px,transparent_1px)] bg-[size:44px_44px]" />
          <div className="scanline-overlay absolute inset-x-0 top-0 h-1/2" />
          <div className="absolute left-4 top-4 flex items-center gap-2 rounded-full border border-rose-400/24 bg-rose-500/10 px-3 py-1 text-xs tracking-[0.14em] text-rose-100">
            <span className="h-2 w-2 rounded-full bg-rose-400 shadow-[0_0_12px_rgba(255,93,115,0.9)]" />
            LIVE
          </div>
          <div className="absolute right-4 top-4 text-xs tracking-[0.14em] text-cyan-100/76">
            {selectedTower?.lineName ?? '线路待同步'}
          </div>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="flex flex-col items-center text-cyan-100/78">
              <Camera className="h-12 w-12 xl:h-14 xl:w-14" />
              <div className="mt-4 font-display text-xl tracking-[0.18em] xl:text-2xl">
                {selectedAlert ? selectedAlert.title : '视频流占位'}
              </div>
              <div className="mt-2 text-sm tracking-[0.14em] text-slate-300/72">
                {weather?.weatherLabel ?? '环境感知待同步'} / {weather?.windSpeed ?? '--'} 米/秒
              </div>
            </div>
          </div>
          <div className="absolute bottom-4 left-4 right-4 grid grid-cols-3 gap-2 text-xs text-slate-300/78">
            <CameraStat label="识别状态" value={selectedAlert ? '锁定' : '巡航'} />
            <CameraStat label="塔台" value={selectedTower ? getTowerLabel(selectedTower) : '--'} />
            <CameraStat label="信号" value="占位" />
          </div>
        </div>

        <div className="grid min-h-0 grid-rows-3 gap-2.5 xl:gap-3">
          {cameraFeeds.map((feed) => (
            <div
              key={feed.id}
              className="relative min-h-0 overflow-hidden border border-cyan-400/14 bg-slate-950/70 px-3 py-2"
            >
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_35%_30%,rgba(20,184,166,0.16),transparent_34%),linear-gradient(135deg,rgba(84,199,177,0.08),transparent)]" />
              <div className="relative z-[1] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs tracking-[0.14em] text-cyan-100">
                  <ScanLine className="h-3.5 w-3.5" />
                  {feed.id}
                </div>
                <span className="rounded-full border border-cyan-400/16 px-2 py-0.5 text-[11px] text-cyan-100/72">
                  {feed.label}
                </span>
              </div>
              <div className="relative z-[1] mt-4 font-display text-lg tracking-[0.14em] text-slate-100">
                {feed.status}
              </div>
              <div className="relative z-[1] mt-1 text-xs text-slate-400/78">
                {towerName}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

interface CameraStatProps {
  label: string
  value: string
}

function CameraStat({ label, value }: CameraStatProps) {
  return (
    <div className="border border-cyan-400/12 bg-slate-950/72 px-3 py-2">
      <div className="text-[11px] tracking-[0.14em] text-cyan-300/68">{label}</div>
      <div className="mt-1 truncate font-display text-sm tracking-[0.1em] text-cyan-100">
        {value}
      </div>
    </div>
  )
}

interface AlertBlackboardProps {
  selectedTower: TowerNode | null
  selectedAlert: AlertRecord | null
  selectedAlertId: string | null
  towerAlerts: AlertRecord[]
  weather: WeatherSnapshot | null
  factors: AlertFactor[]
  onSelectAlert: (alertId: string) => void
  onExport: () => void
  isExporting: boolean
}

function AlertBlackboard({
  selectedTower,
  selectedAlert,
  selectedAlertId,
  towerAlerts,
  weather,
  factors,
  onSelectAlert,
  onExport,
  isExporting,
}: AlertBlackboardProps) {
  return (
    <section className="tech-card flex min-h-0 flex-col p-4 xl:p-5">
      <div className="panel-corners">
        <span />
        <span />
        <span />
        <span />
      </div>

      <header className="relative z-[1] mb-3 flex items-start justify-between gap-4">
        <div>
          <div className="font-display text-xs tracking-[0.2em] text-cyan-300/80">
            ALERT BLACKBOARD
          </div>
          <h2 className="glow-text mt-1 font-display text-lg tracking-[0.16em] text-cyan-100 xl:text-xl">
            预警研判黑板
          </h2>
        </div>
        <button
          type="button"
          onClick={onExport}
          disabled={!selectedAlert || isExporting}
          className="flex items-center gap-2 border border-cyan-300/26 bg-cyan-300/10 px-3 py-2 text-xs tracking-[0.14em] text-cyan-100 transition hover:border-cyan-200/46 hover:bg-cyan-300/16 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Download className="h-4 w-4" />
          {isExporting ? '正在导出' : '导出 Word'}
        </button>
      </header>

      <div className="relative z-[1] min-h-0 flex-1 overflow-hidden border border-cyan-400/14 bg-[#f7fffc] p-3 shadow-[inset_0_0_28px_rgba(20,184,166,0.08)] xl:p-4">
        {selectedAlert ? (
          <div className="grid h-full min-h-0 grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] gap-3 xl:gap-4">
            <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-3">
              <AlertImageBoard alert={selectedAlert} tower={selectedTower} />
              <TowerAlertTabs
                alerts={towerAlerts}
                selectedAlertId={selectedAlertId}
                onSelectAlert={onSelectAlert}
              />
            </div>

            <div className="min-h-0 overflow-auto pr-1">
              <AlertForm
                alert={selectedAlert}
                tower={selectedTower}
                weather={weather}
                factors={factors}
              />
            </div>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-center">
            <div>
              <CircleAlert className="mx-auto h-10 w-10 text-cyan-300/68" />
              <div className="mt-4 font-display text-xl tracking-[0.16em] text-cyan-100">
                该塔台暂无活动预警
              </div>
              <div className="mt-2 text-sm tracking-[0.12em] text-slate-300/72">
                {selectedTower?.name ?? '请选择塔台'} 当前没有待研判告警。
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

interface AlertImageBoardProps {
  alert: AlertRecord
  tower: TowerNode | null
}

function AlertImageBoard({ alert, tower }: AlertImageBoardProps) {
  const risk = riskView[alert.riskLevel]

  return (
    <div className="relative min-h-0 overflow-hidden border border-cyan-400/16 bg-slate-950">
      <img
        src={alert.imageUrl}
        alt={alert.title}
        onError={(event) => handleAlertImageError(event, alert.imageFallbackUrl)}
        className="h-full w-full object-cover opacity-92"
      />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_28%,rgba(0,0,0,0.36)_100%)]" />
      <div className="absolute left-4 top-4 flex items-center gap-2 border border-cyan-300/22 bg-black/62 px-3 py-2 text-xs tracking-[0.14em] text-cyan-100 backdrop-blur">
        <ImageIcon className="h-4 w-4" />
        预警抓拍
      </div>
      <div
        className={[
          'absolute right-4 top-4 flex items-center gap-2 border px-3 py-2 text-xs tracking-[0.14em] backdrop-blur',
          risk.className,
        ].join(' ')}
      >
        <span className={['h-2.5 w-2.5 rounded-full', risk.dotClassName].join(' ')} />
        {risk.label}
      </div>
      <div className="absolute bottom-4 left-4 right-4 border border-cyan-300/18 bg-black/68 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2 text-xs tracking-[0.14em] text-cyan-200/76">
          <LocateFixed className="h-4 w-4" />
          {tower?.lineName ?? '线路待同步'}
        </div>
        <div className="mt-2 font-display text-2xl tracking-[0.12em] text-cyan-100">
          {alert.title}
        </div>
        <div className="mt-2 line-clamp-2 text-sm leading-6 text-slate-200/88">
          {alert.diagnosis}
        </div>
      </div>
    </div>
  )
}

interface TowerAlertTabsProps {
  alerts: AlertRecord[]
  selectedAlertId: string | null
  onSelectAlert: (alertId: string) => void
}

function TowerAlertTabs({
  alerts,
  selectedAlertId,
  onSelectAlert,
}: TowerAlertTabsProps) {
  if (alerts.length <= 1) {
    return (
      <div className="border border-cyan-400/12 bg-slate-950/70 px-3 py-2 text-xs tracking-[0.13em] text-slate-300/72">
        同塔预警：{alerts.length ? '当前仅 1 条活动预警' : '暂无'}
      </div>
    )
  }

  return (
    <div className="flex gap-2 overflow-auto pb-1">
      {alerts.map((alert) => {
        const active = alert.id === selectedAlertId
        const risk = riskView[alert.riskLevel]

        return (
          <button
            key={alert.id}
            type="button"
            onClick={() => onSelectAlert(alert.id)}
            className={[
              'min-w-[168px] border px-3 py-2 text-left transition',
              active
                ? 'border-cyan-300/36 bg-cyan-300/12 text-cyan-100'
                : 'border-cyan-400/12 bg-slate-950/70 text-slate-300/76 hover:border-cyan-300/28',
            ].join(' ')}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm">{alert.title}</span>
              <span className={['h-2 w-2 shrink-0 rounded-full', risk.dotClassName].join(' ')} />
            </div>
            <div className="mt-1 text-xs text-slate-400/76">{alert.timestamp}</div>
          </button>
        )
      })}
    </div>
  )
}

interface AlertFormProps {
  alert: AlertRecord
  tower: TowerNode | null
  weather: WeatherSnapshot | null
  factors: AlertFactor[]
}

function AlertForm({ alert, tower, weather, factors }: AlertFormProps) {
  const risk = riskView[alert.riskLevel]
  const baseRows = [
    { label: '预警编号', value: alert.id },
    { label: '预警等级', value: risk.label },
    { label: '发生位置', value: tower ? `${tower.name} / ${alert.location}` : alert.location },
    { label: '告警来源', value: alert.source ?? '在线监测链路' },
    { label: '发现时间', value: alert.timestamp },
    { label: '影响范围', value: alert.affectedRange ?? '待研判' },
    { label: '模型置信度', value: alert.confidence === undefined ? '--' : `${alert.confidence}%` },
    { label: '诊断摘要', value: alert.diagnosis },
  ]

  return (
    <div className="grid gap-3 xl:gap-4">
      <FormSection
        title="预警基础表单"
        icon={<FileText className="h-4 w-4" />}
      >
        <InfoGrid rows={baseRows} danger={alert.riskLevel === 'high'} />
      </FormSection>

      <FormSection
        title="天气与风险因素"
        icon={<CloudDrizzle className="h-4 w-4" />}
      >
        <WeatherSnapshotGrid weather={weather} />
        <div className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
          {factors.map((factor) => (
            <div
              key={`${factor.label}-${factor.value}`}
              className={[
                'border px-3 py-2.5',
                factorToneClass[factor.tone ?? 'info'],
              ].join(' ')}
            >
              <div className="text-[11px] tracking-[0.14em] opacity-72">{factor.label}</div>
              <div className="mt-1 truncate font-display text-lg tracking-[0.08em]">
                {factor.value}
              </div>
            </div>
          ))}
        </div>
      </FormSection>

      <FormSection
        title="智能体输出表单"
        icon={<Bot className="h-4 w-4" />}
      >
        <AgentOutputTable agents={alert.agentOutputs ?? []} />
      </FormSection>
    </div>
  )
}

interface FormSectionProps {
  title: string
  icon: ReactNode
  children: ReactNode
}

function FormSection({ title, icon, children }: FormSectionProps) {
  return (
    <section className="border border-cyan-400/14 bg-slate-950/72 p-3 xl:p-4">
      <div className="mb-3 flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-200/78">
        {icon}
        {title}
      </div>
      {children}
    </section>
  )
}

interface InfoGridProps {
  rows: Array<{ label: string; value: string }>
  danger?: boolean
}

function InfoGrid({ rows, danger }: InfoGridProps) {
  return (
    <dl className="grid grid-cols-2 border border-cyan-400/12 text-sm">
      {rows.map((row) => (
        <div
          key={row.label}
          className="grid grid-cols-[96px_minmax(0,1fr)] border-b border-cyan-400/10 last:border-b-0 even:border-l even:border-cyan-400/10 xl:grid-cols-[112px_minmax(0,1fr)]"
        >
          <dt className="bg-cyan-400/[0.07] px-3 py-2 text-xs tracking-[0.12em] text-cyan-300/72">
            {row.label}
          </dt>
          <dd
            className={[
              'min-w-0 px-3 py-2 leading-5 text-slate-200/88',
              danger && row.label === '预警等级' ? 'text-rose-100' : '',
            ].join(' ')}
          >
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

interface WeatherSnapshotGridProps {
  weather: WeatherSnapshot | null
}

function WeatherSnapshotGrid({ weather }: WeatherSnapshotGridProps) {
  const items = [
    {
      label: '温度',
      value: weather ? `${weather.temperatureC}°C` : '--',
      icon: <Thermometer className="h-4 w-4" />,
    },
    {
      label: '湿度',
      value: weather ? `${weather.humidity}%` : '--',
      icon: <CloudDrizzle className="h-4 w-4" />,
    },
    {
      label: '风速',
      value: weather ? `${weather.windSpeed} 米/秒` : '--',
      icon: <Wind className="h-4 w-4" />,
    },
    {
      label: '风向',
      value: weather?.windDirection ?? '--',
      icon: <Gauge className="h-4 w-4" />,
    },
  ]

  return (
    <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
      {items.map((item) => (
        <div
          key={item.label}
          className="border border-cyan-400/12 bg-black/44 px-3 py-2.5"
        >
          <div className="flex items-center gap-2 text-xs tracking-[0.13em] text-cyan-300/72">
            {item.icon}
            {item.label}
          </div>
          <div className="mt-1 truncate font-display text-lg tracking-[0.08em] text-cyan-100">
            {item.value}
          </div>
        </div>
      ))}
      <div className="col-span-2 border border-cyan-400/12 bg-black/44 px-3 py-2.5 xl:col-span-4">
        <div className="text-xs tracking-[0.13em] text-cyan-300/72">气象提示</div>
        <div className="mt-1 text-sm leading-5 text-slate-200/86">
          {weather?.warningLabel ?? weather?.weatherLabel ?? '暂无气象快照。'}
        </div>
      </div>
    </div>
  )
}

interface AgentOutputTableProps {
  agents: AlertAgentOutput[]
}

function AgentOutputTable({ agents }: AgentOutputTableProps) {
  if (!agents.length) {
    return (
      <div className="border border-cyan-400/12 bg-black/44 px-3 py-4 text-center text-sm text-slate-300/76">
        暂无智能体输出。
      </div>
    )
  }

  return (
    <div className="overflow-x-auto border border-cyan-400/12">
      <table className="min-w-[920px] table-fixed border-collapse text-left text-sm">
        <thead className="bg-cyan-400/8 text-xs tracking-[0.12em] text-cyan-200/78">
          <tr>
            <th className="w-[158px] border-b border-cyan-400/12 px-3 py-2 font-medium">
              智能体
            </th>
            <th className="w-[108px] border-b border-cyan-400/12 px-3 py-2 font-medium">
              状态
            </th>
            <th className="w-[260px] border-b border-cyan-400/12 px-3 py-2 font-medium">
              输出结论
            </th>
            <th className="w-[260px] border-b border-cyan-400/12 px-3 py-2 font-medium">
              处置建议
            </th>
            <th className="w-[220px] border-b border-cyan-400/12 px-3 py-2 font-medium">
              证据
            </th>
          </tr>
        </thead>
        <tbody>
          {agents.map((agent) => (
            <AgentRow key={agent.id} agent={agent} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface AgentRowProps {
  agent: AlertAgentOutput
}

function AgentRow({ agent }: AgentRowProps) {
  return (
    <tr className="border-b border-cyan-400/10 last:border-b-0">
      <td className="px-3 py-3 align-top">
        <div className="font-display text-sm tracking-[0.08em] text-cyan-100">
          {agent.agentName}
        </div>
        <div className="mt-1 text-xs leading-4 text-slate-400/80">{agent.role}</div>
        <div className="mt-2 text-[11px] tracking-[0.12em] text-slate-500">
          {agent.updatedAt}
        </div>
      </td>
      <td className="px-3 py-3 align-top">
        <div className="rounded-full border border-cyan-400/16 bg-cyan-400/8 px-2 py-1 text-center text-xs text-cyan-100">
          {agent.status}
        </div>
        <div className="mt-2 font-display text-2xl tracking-[0.08em] text-cyan-100">
          {agent.confidence}%
        </div>
      </td>
      <td className="px-3 py-3 align-top leading-6 text-slate-200/88">{agent.conclusion}</td>
      <td className="px-3 py-3 align-top leading-6 text-slate-200/88">
        {agent.recommendation}
      </td>
      <td className="px-3 py-3 align-top">
        <div className="grid gap-1.5">
          {agent.evidence.map((item) => (
            <div
              key={item}
              className="border border-cyan-400/10 bg-black/36 px-2 py-1 text-xs leading-4 text-slate-300/82"
            >
              {item}
            </div>
          ))}
        </div>
      </td>
    </tr>
  )
}
