import { CheckCircle2 } from 'lucide-react'

interface ToastNoticeProps {
  open: boolean
  title: string
  message: string
  onClose: () => void
}

export function ToastNotice({
  open,
  title,
  message,
  onClose,
}: ToastNoticeProps) {
  return (
    <div
      className={[
        'pointer-events-none fixed bottom-6 right-6 z-50 transition-all duration-300',
        open ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0',
      ].join(' ')}
    >
      <div className="tech-card max-w-sm px-4 py-3 text-slate-100 shadow-[0_0_36px_rgba(20,184,166,0.18)]">
        <div className="panel-corners">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="relative z-[1] flex items-start gap-3">
          <div className="mt-0.5 rounded-full bg-emerald-400/12 p-2 text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-display text-sm uppercase tracking-[0.24em] text-cyan-100">
              {title}
            </div>
            <div className="mt-1 text-sm text-slate-300/85">{message}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="pointer-events-auto text-xs uppercase tracking-[0.2em] text-cyan-200/70 transition hover:text-cyan-100"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}
