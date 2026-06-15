import type { ReactNode } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CloudDrizzle, Gauge, Thermometer, Wind } from 'lucide-react'

import type { TowerDetail, WeatherTrendPoint } from '../../../services/types'
import { TechCard } from '../../../shared/ui/TechCard'

interface WeatherPanelProps {
  detail: TowerDetail | null
  fallbackSeries: WeatherTrendPoint[]
}

export function WeatherPanel({ detail, fallbackSeries }: WeatherPanelProps) {
  const chartData = detail?.recentTrend ?? fallbackSeries
  const weather = detail?.weather
  const currentRiskIndex = chartData.at(-1)?.riskIndex ?? 0
  const ringDegrees = Math.min(360, Math.round((currentRiskIndex / 100) * 360))

  return (
    <TechCard
      title="重点区域环境监测"
      className="h-full min-h-0 animate-fade-slide-in [animation-delay:240ms]"
      contentClassName="h-full"
    >
      <div className="grid h-full min-h-0 grid-cols-[190px_minmax(0,1fr)] gap-3 xl:grid-cols-[208px_minmax(0,1fr)] xl:gap-4">
        <div className="flex min-h-0 flex-col gap-3 xl:gap-4">
          <div className="rounded-[20px] border border-cyan-400/14 bg-slate-950/55 p-3 xl:p-4">
            <div className="text-xs tracking-[0.18em] text-cyan-300/72">
              风险指数
            </div>
            <div className="mt-3 flex justify-center xl:mt-4">
              <div
                className="relative flex h-28 w-28 items-center justify-center rounded-full xl:h-32 xl:w-32"
                style={{
                  background: `conic-gradient(rgba(20,184,166,0.95) ${ringDegrees}deg, rgba(20,184,166,0.1) ${ringDegrees}deg 360deg)`,
                }}
              >
                <div className="flex h-[92px] w-[92px] flex-col items-center justify-center rounded-full bg-[#f7fffc] shadow-[inset_0_0_26px_rgba(20,184,166,0.1)] xl:h-[108px] xl:w-[108px]">
                  <div className="font-display text-3xl tracking-[0.14em] text-cyan-100 xl:text-4xl">
                    {currentRiskIndex}
                  </div>
                  <div className="mt-1 text-sm tracking-[0.12em] text-slate-400">
                    风险
                  </div>
                </div>
              </div>
            </div>
            <div className="mt-3 text-center text-sm text-slate-300/80 xl:mt-4">
              {detail?.tower.name ?? '未选中塔位'}
            </div>
          </div>

          <div className="rounded-[20px] border border-cyan-400/14 bg-slate-950/55 p-3 xl:p-4">
            <div className="text-xs tracking-[0.18em] text-cyan-300/72">
              极端天气提示
            </div>
            <div
              className={[
                'mt-3 rounded-xl border px-3 py-3 text-sm',
                weather?.warningLabel
                  ? 'border-rose-400/25 bg-rose-500/8 text-rose-100'
                  : 'border-cyan-400/12 bg-cyan-500/6 text-slate-300/80',
              ].join(' ')}
            >
              {weather?.warningLabel ?? '当前未触发极端天气高亮。'}
            </div>
          </div>
        </div>

        <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3 xl:gap-4">
          <div className="grid grid-cols-2 gap-2.5 xl:gap-3">
            <MetricBox
              icon={<Thermometer className="h-4 w-4" />}
              label="温度"
              value={`${weather?.temperatureC ?? '--'}°C`}
            />
            <MetricBox
              icon={<CloudDrizzle className="h-4 w-4" />}
              label="湿度"
              value={`${weather?.humidity ?? '--'}%`}
            />
            <MetricBox
              icon={<Wind className="h-4 w-4" />}
              label="风速"
              value={`${weather?.windSpeed ?? '--'} 米/秒`}
              danger={(weather?.windSpeed ?? 0) >= 11}
            />
            <MetricBox
              icon={<Gauge className="h-4 w-4" />}
              label="风向"
              value={weather?.windDirection ?? '--'}
            />
          </div>

          <div className="min-h-0 rounded-[20px] border border-cyan-400/14 bg-slate-950/55 p-2.5 xl:p-3">
            <div className="mb-3 flex items-center justify-between">
              <div>
                  <div className="text-xs tracking-[0.18em] text-cyan-300/72">
                    过去 24 小时趋势
                  </div>
                <div className="mt-1 text-sm text-slate-300/80">
                  {weather?.weatherLabel ?? '环境传感器待更新'}
                </div>
              </div>
              <div className="rounded-full border border-cyan-400/18 px-3 py-1 text-xs tracking-[0.14em] text-cyan-100/76">
                环境感知链路
              </div>
            </div>

            <div className="h-full min-h-[132px] xl:min-h-[156px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="riskFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#14b8a6" stopOpacity={0.55} />
                      <stop offset="100%" stopColor="#14b8a6" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(13, 148, 136, 0.12)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#5c746f', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#5c746f', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={34}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '14px',
                      border: '1px solid rgba(13,148,136,0.16)',
                      background: 'rgba(255, 255, 255, 0.96)',
                      boxShadow: '0 14px 30px rgba(15,118,110,0.1)',
                    }}
                    labelStyle={{ color: '#173b38', letterSpacing: '0' }}
                    itemStyle={{ color: '#173b38' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="riskIndex"
                    stroke="#14b8a6"
                    strokeWidth={2.2}
                    fill="url(#riskFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </TechCard>
  )
}

interface MetricBoxProps {
  icon: ReactNode
  label: string
  value: string
  danger?: boolean
}

function MetricBox({ icon, label, value, danger }: MetricBoxProps) {
  return (
    <div className="rounded-[18px] border border-cyan-400/14 bg-slate-950/55 p-2.5 xl:p-3">
      <div className="flex items-center gap-2 text-xs tracking-[0.16em] text-cyan-300/72">
        {icon}
        {label}
      </div>
      <div
        className={[
          'mt-2.5 font-display text-[24px] tracking-[0.12em] xl:mt-3 xl:text-[28px] xl:tracking-[0.14em]',
          danger ? 'danger-text animate-pulse text-rose-200' : 'glow-text text-cyan-100',
        ].join(' ')}
      >
        {value}
      </div>
    </div>
  )
}
