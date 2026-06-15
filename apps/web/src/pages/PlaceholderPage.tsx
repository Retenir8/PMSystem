import { Construction, Layers3 } from 'lucide-react'

import { CyberHeader } from '../features/dashboard/components/CyberHeader'
import { TechCard } from '../shared/ui/TechCard'

interface PlaceholderPageProps {
  title: string
  description: string
}

export function PlaceholderPage({
  title,
  description,
}: PlaceholderPageProps) {
  return (
    <main className="dashboard-shell mx-auto flex h-[100dvh] w-[min(100vw-20px,2280px)] flex-col gap-3 px-4 py-3 text-slate-100 xl:w-[min(100vw-28px,2360px)] xl:gap-4 xl:px-5 xl:py-4">
      <CyberHeader />

      <div className="flex min-h-0 flex-1 items-center justify-center">
        <TechCard
          title={title}
          className="w-full max-w-3xl px-6 py-6"
        >
          <div className="grid gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
            <div className="flex items-center justify-center rounded-[24px] border border-cyan-400/14 bg-slate-950/55 p-6 text-cyan-200">
              <Layers3 className="h-20 w-20 animate-float" />
            </div>
            <div>
              <div className="flex items-center gap-2 text-xs tracking-[0.18em] text-cyan-300/72">
                <Construction className="h-4 w-4" />
                建设中
              </div>
              <div className="mt-4 font-display text-3xl tracking-[0.18em] text-cyan-100">
                {title}
              </div>
              <div className="mt-4 text-base leading-7 text-slate-300/84">
                {description}
              </div>
              <div className="mt-6 rounded-[18px] border border-cyan-400/14 bg-slate-950/55 px-4 py-4 text-sm leading-6 text-slate-300/78">
                当前已完成首页大屏展示层、模拟数据服务和基础路由骨架。后续可继续沿用同一套主题与组件体系扩展二级页面。
              </div>
            </div>
          </div>
        </TechCard>
      </div>
    </main>
  )
}
