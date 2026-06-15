interface DigitFlipperProps {
  label: string
  value: number
  note: string
}

export function DigitFlipper({ label, value, note }: DigitFlipperProps) {
  const formatted = new Intl.NumberFormat('zh-CN').format(value)

  return (
    <div className="tech-card w-full max-w-[230px] px-3 py-2.5">
      <div className="panel-corners">
        <span />
        <span />
        <span />
        <span />
      </div>
      <div className="relative z-[1] flex items-center justify-between text-xs tracking-[0.2em] text-cyan-300/70">
        <span className="truncate">{label}</span>
        <span className="rounded-full border border-cyan-400/20 px-2 py-0.5 text-[11px] tracking-[0.12em] text-cyan-100/70">
          实时
        </span>
      </div>
      <div className="relative z-[1] mt-2 flex items-center gap-1">
        {formatted.split('').map((char, index) =>
          char === ',' ? (
            <span
              key={`${char}-${index}`}
              className="px-0.5 text-xl font-semibold text-cyan-200/70"
            >
              ,
            </span>
          ) : (
            <span
              key={`${char}-${index}`}
              className="min-w-7 border border-cyan-400/18 bg-slate-950/62 px-1.5 py-0.5 text-center font-display text-xl text-cyan-100 shadow-[inset_0_0_12px_rgba(20,184,166,0.07)]"
            >
              {char}
            </span>
          ),
        )}
      </div>
      <div className="relative z-[1] mt-2 truncate text-xs text-slate-300/78">{note}</div>
    </div>
  )
}
