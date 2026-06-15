import { useEffect, useState } from 'react'
import { ShieldEllipsis } from 'lucide-react'
import { NavLink } from 'react-router-dom'

import { navItems } from '../../../app/navigation'
import type { DashboardSummary } from '../../../services/types'
import { DigitFlipper } from '../../../shared/ui/DigitFlipper'

interface CyberHeaderProps {
  summary?: DashboardSummary
}

function formatClock(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function CyberHeader({ summary }: CyberHeaderProps) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date())
    }, 1000)

    return () => {
      window.clearInterval(timer)
    }
  }, [])

  return (
    <header className="grid grid-cols-[220px_minmax(0,1fr)_300px] items-center gap-3 animate-fade-slide-in xl:grid-cols-[240px_minmax(0,1fr)_340px]">
      <DigitFlipper
        label="当前接入设备总数"
        value={summary?.equipmentCount ?? 0}
        note={`累计无故障运行 ${new Intl.NumberFormat('zh-CN').format(summary?.safeHours ?? 0)} 小时`}
      />

      <div className="min-w-0">
        <div className="tech-card px-4 py-3 xl:px-5">
          <div className="panel-corners">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="relative z-[1] flex items-center justify-center gap-3 text-center">
            <ShieldEllipsis className="h-5 w-5 shrink-0 text-cyan-300/72" />
            <h1 className="glow-text truncate font-display text-[24px] tracking-[0.18em] text-cyan-100 xl:text-[29px] xl:tracking-[0.22em]">
              输电线路协同运维智能体调度中心
            </h1>
          </div>
        </div>

        <nav className="mt-2 flex items-center justify-center gap-2">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                [
                  'rounded-full border px-4 py-1.5 text-center text-[13px] tracking-[0.14em] transition',
                  isActive
                    ? 'border-cyan-300/38 bg-cyan-300/10 text-cyan-100 shadow-[0_0_16px_rgba(20,184,166,0.14)]'
                    : 'border-cyan-400/12 bg-slate-950/32 text-slate-300/72 hover:border-cyan-300/24 hover:text-cyan-100',
                ].join(' ')
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="tech-card px-4 py-2.5 xl:px-5">
        <div className="panel-corners">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="relative z-[1]">
          <div className="flex items-center justify-between gap-2 text-xs tracking-[0.16em] text-cyan-300/70">
            <span>系统时钟</span>
            <span className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1 text-emerald-200">
              主站在线
            </span>
          </div>
          <div className="mt-2 whitespace-nowrap font-display text-[25px] leading-none tracking-[0.08em] text-cyan-100 tabular-nums xl:text-[29px]">
            {formatClock(now)}
          </div>
        </div>
      </div>
    </header>
  )
}
