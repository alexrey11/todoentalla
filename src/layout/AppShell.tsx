import { type ReactNode } from 'react';

interface AppShellProps {
  sidebar: ReactNode;
  sidebarWidth?: string;
  children: ReactNode;
}

export function AppShell({ sidebar, children }: AppShellProps) {
  return (
    <div className="app-shell flex h-screen w-full overflow-hidden bg-slate-950">
      <a
        href="#contenido-principal"
        className="sr-only z-[60] rounded-md bg-blue-600 px-4 py-3 text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Saltar al contenido
      </a>
      {sidebar}
      <div className="app-shell-content flex min-w-0 flex-1 flex-col overflow-hidden">
        <main
          id="contenido-principal"
          tabIndex={-1}
          className="app-main min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4 md:p-6"
        >
          <div className="mx-auto w-full max-w-7xl min-w-0">{children}</div>
        </main>
      </div>
    </div>
  );
}
