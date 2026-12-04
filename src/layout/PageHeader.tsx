import { type ReactNode } from 'react';
import { cn } from '@/utils/cn';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, actions, icon, className }: PageHeaderProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-3 border-b border-white/10 py-3 sm:py-4',
        'md:flex-row md:items-center md:justify-between md:gap-4',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3 pl-12 md:pl-0">
        {icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-slate-800 text-slate-300">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h1 className="break-words text-xl font-semibold tracking-tight text-white sm:text-2xl">
            {title}
          </h1>
          {subtitle && <p className="mt-0.5 break-words text-sm text-slate-400">{subtitle}</p>}
        </div>
      </div>
      {actions && (
        <div className="flex min-w-0 flex-wrap items-center gap-2 pl-12 md:pl-0">
          {actions}
        </div>
      )}
    </div>
  );
}
