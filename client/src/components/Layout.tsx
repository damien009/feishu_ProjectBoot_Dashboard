import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, Users, ScrollText } from 'lucide-react';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: '同步控制台', icon: <LayoutDashboard className="w-4 h-4" />, end: true },
  { to: '/contacts', label: '通讯录管理', icon: <Users className="w-4 h-4" /> },
  { to: '/execution-logs', label: '执行记录', icon: <ScrollText className="w-4 h-4" /> },
];

const Layout = () => {
  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-[hsl(39_45%_95%)] to-[hsl(36_35%_92%)]">
      <header className="sticky top-0 z-20 backdrop-blur-md bg-[hsl(39_40%_96%)]/80 border-b border-border">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-primary flex items-center justify-center shadow-sm">
              <LayoutDashboard className="w-5 h-5 text-primary-foreground" />
            </div>
            <span className="font-semibold text-lg tracking-tight text-foreground">
              飞书同步控制台
            </span>
          </div>
          <nav className="flex items-center gap-1">
            {NAV_ITEMS.map((item: NavItem) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }: { isActive: boolean }) =>
                  [
                    'flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                  ].join(' ')
                }
              >
                {item.icon}
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
};

export default Layout;
