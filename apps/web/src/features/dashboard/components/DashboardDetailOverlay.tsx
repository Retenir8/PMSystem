import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

export type DashboardDetailPanel = 'alerts' | 'weather' | 'dispatch'

interface DashboardDetailOverlayProps {
  open: boolean
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
}

export function DashboardDetailOverlay({
  open,
  title,
  subtitle,
  onClose,
  children,
}: DashboardDetailOverlayProps) {
  useEffect(() => {
    if (!open) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose])

  if (!open) {
    return null
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/72 px-6 py-6 backdrop-blur-sm">
      <button
        type="button"
        aria-label="关闭详情"
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />

      <div className="relative z-[1] flex h-[min(82vh,860px)] w-[min(88vw,1320px)] flex-col overflow-hidden rounded-[24px] border border-cyan-400/16 bg-white/95 shadow-[0_0_50px_rgba(20,184,166,0.12)]">
        <div className="flex items-center justify-between border-b border-cyan-400/10 px-6 py-4">
          <div className="min-w-0">
            {subtitle ? (
              <div className="font-display text-xs tracking-[0.18em] text-cyan-300/74">
                {subtitle}
              </div>
            ) : null}
            <div
              className={[
                'font-display text-2xl tracking-[0.16em] text-cyan-100',
                subtitle ? 'mt-2' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {title}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-full border border-cyan-400/18 bg-slate-950/55 px-4 py-2 text-sm tracking-[0.16em] text-cyan-100 transition hover:border-cyan-300/35 hover:bg-cyan-500/10"
          >
            <X className="h-4 w-4" />
            关闭
          </button>
        </div>

        <div className="min-h-0 flex-1 p-4">{children}</div>
      </div>
    </div>
  )
}
