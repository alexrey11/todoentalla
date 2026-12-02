import { useState, useEffect, type ReactNode } from 'react';
import { cn } from '@/utils/cn';

interface AppShellProps {
  sidebar: ReactNode;
  sidebarWidth?: string; // Se mantiene por compatibilidad, pero usaremos el estado interno
  children: ReactNode;
}

export function AppShell({ sidebar, children }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(() => {
    return localStorage.getItem('cc.sidebar-collapsed') === 'true';
  });

  useEffect(() => {
    const handleToggle = () => {
      setCollapsed(localStorage.getItem('cc.sidebar-collapsed') === 'true');
    };
    window.addEventListener('sidebar-toggle', handleToggle);
    return () => window.removeEventListener('sidebar-toggle', handleToggle);
  }, []);

  return (
    <div className="min-h-screen bg-slate-950">
      {sidebar}
      <div
        className={cn(
          'min-h-screen transition-all duration-300 ease-in-out',
          collapsed ? 'lg:pl-16' : 'lg:pl-64'
        )}
      >
        <main className="p-4 md:p-6 max-w-7xl mx-auto">{children}</main>
      </div>
    </div>
  );
}