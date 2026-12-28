import { type ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { NotificationBell } from '@/components/NotificationBell';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, actions, icon, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        'app-page-header flex min-w-0 flex-col gap-3 border-b border-white/10 py-3 sm:py-4 lg:flex-row lg:items-center lg:justify-between lg:gap-4',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3 pl-12 lg:pl-0">
        {icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-slate-800 text-slate-300">
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-xl font-semibold tracking-tight text-white sm:text-2xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-0.5 break-words text-sm text-slate-400">{subtitle}</p>
          )}
        </div>
      </div>

      {/* Acciones + campanita (siempre visible) */}
      <div className="app-page-header-actions ml-auto flex w-full min-w-0 flex-nowrap items-center justify-end gap-2 md:ml-0 md:w-auto [&>button]:max-w-full">
        {actions}
        <NotificationBell />
      </div>
    </header>
  );
}