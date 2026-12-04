import { type ReactNode } from 'react';

interface AppShellProps {
  sidebar: ReactNode;
  sidebarWidth?: string;
  children: ReactNode;
}

export function AppShell({ sidebar, children }: AppShellProps) {
  return (
    <div className="app-shell flex h-screen w-full overflow-hidden bg-slate-950">
      {sidebar}
      <div className="app-shell-content flex min-w-0 flex-1 flex-col overflow-hidden">
        <main className="app-main min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4 md:p-6">
          <div className="mx-auto w-full max-w-7xl min-w-0">{children}</div>
        </main>
      </div>
    </div>
  );
}
