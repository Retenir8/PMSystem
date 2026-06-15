import type { PropsWithChildren, ReactNode } from 'react'

interface TechCardProps extends PropsWithChildren {
  title: string
  subtitle?: string
  headerAction?: ReactNode
  className?: string
  contentClassName?: string
}

export function TechCard({
  title,
  subtitle,
  headerAction,
  className,
  contentClassName,
  children,
}: TechCardProps) {
  return (
    <section
      className={['tech-card flex min-h-0 flex-col p-4 text-slate-100 xl:p-5', className]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="panel-corners">
        <span />
        <span />
        <span />
        <span />
      </div>

      <header className="relative z-[1] mb-4 flex items-start justify-between gap-4">
        <div>
          {subtitle ? (
            <div className="font-display text-xs tracking-[0.2em] text-cyan-300/80">
              {subtitle}
            </div>
          ) : null}
          <h2
            className={[
              'glow-text font-display text-lg tracking-[0.16em] text-cyan-100 xl:text-xl',
              subtitle ? 'mt-2' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {title}
          </h2>
        </div>
        {headerAction ? <div className="shrink-0">{headerAction}</div> : null}
      </header>

      <div
        className={['relative z-[1] min-h-0 flex-1', contentClassName]
          .filter(Boolean)
          .join(' ')}
      >
        {children}
      </div>
    </section>
  )
}
