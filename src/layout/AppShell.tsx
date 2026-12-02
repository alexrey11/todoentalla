import { type ReactNode } from 'react';

interface AppShellProps {
  sidebar: ReactNode;
  sidebarWidth?: string; // Se mantiene por compatibilidad con App.tsx, pero ya no se usa
  children: ReactNode;
}

export function AppShell({ sidebar, children }: AppShellProps) {
  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-950">
      {/* 
        El sidebar ahora es parte del flujo flex. 
        Ya no es fixed, por lo que al girar la tablet o colapsarlo, 
        el contenido se ajusta automáticamente sin romperse.
      */}
      {sidebar}

      {/* El contenido ocupa el resto de la pantalla con flex-1 */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <main className="flex-1 overflow-y-auto p-4 md:p-6 w-full">
          <div className="max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}