import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Menu, X, Network, LogOut, UserCircle2, Bell, Moon, Sun } from 'lucide-react';
import { PRIMARY_NAV_ITEMS } from './navigation.js';
import { clientConfig } from '../../config/env.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { tokenStorage } from '../../api/client.js';
import { getUnreadCount } from '../../api/notificationsApi.js';
import { createNotificationSocket } from '../../api/socketClient.js';

function NavList({ onNavigate }) {
  return (
    <nav aria-label="Primary navigation" className="flex-1 space-y-1 px-3 py-4">
      {PRIMARY_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-primary text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

/**
 * Reusable enterprise operations console layout shell with responsive sidebar and topbar.
 */
export function AppLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [theme, setTheme] = useState(() => {
    try {
      return window.localStorage.getItem('agentconnect_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('agentconnect_theme', theme);
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const refreshUnread = useCallback(async () => {
    try {
      const data = await getUnreadCount();
      if (typeof data?.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    } catch {
      // Keep badge resilient if notification telemetry is temporarily unreachable
    }
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    refreshUnread();

    const handleLocalRefresh = () => {
      refreshUnread();
    };
    window.addEventListener('agentconnect:notifications-updated', handleLocalRefresh);

    const token = tokenStorage.get();
    const socket = token ? createNotificationSocket(token) : null;
    if (socket) {
      socket.on('notification:unread_count', (stats) => {
        if (typeof stats?.unreadCount === 'number') {
          setUnreadCount(stats.unreadCount);
        }
      });
      socket.on('notification:new', () => {
        window.dispatchEvent(new CustomEvent('agentconnect:notifications-socket-event'));
        refreshUnread();
      });
      socket.on('notification:updated', () => {
        window.dispatchEvent(new CustomEvent('agentconnect:notifications-socket-event'));
        refreshUnread();
      });
    }

    return () => {
      window.removeEventListener('agentconnect:notifications-updated', handleLocalRefresh);
      if (socket) {
        socket.close();
      }
    };
  }, [user, refreshUnread]);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-canvas text-navy lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-slate-900 text-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-800 px-5">
          <Network className="h-6 w-6 text-blue-400" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold tracking-tight">{clientConfig.appName}</p>
            <p className="text-xs text-slate-400">Operations Console</p>
          </div>
        </div>
        <NavList />
        <div className="border-t border-slate-800 p-3">
          {user && (
            <div className="mb-2 flex items-center gap-2.5 rounded-md bg-slate-800/70 px-3 py-2">
              <UserCircle2 className="h-5 w-5 shrink-0 text-blue-300" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{user.name}</p>
                <p className="text-[11px] uppercase tracking-wide text-slate-300">{user.role}</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile navigation drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-64 flex-col bg-slate-900 text-white">
            <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
              <div className="flex items-center gap-2">
                <Network className="h-5 w-5 text-blue-400" aria-hidden="true" />
                <span className="text-sm font-semibold">{clientConfig.appName}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <NavList onNavigate={() => setMobileNavOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-border bg-surface px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              className="rounded-md border border-border p-2 text-navy hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-sm font-medium text-slate-600">
              B2B Agent Network &amp; Semantic Relevance Routing
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs font-medium text-navy hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <Link
              to="/notifications"
              aria-label={
                unreadCount > 0
                  ? `Notification center (${unreadCount} unread)`
                  : 'Notification center'
              }
              className="relative inline-flex items-center gap-1.5 rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs font-medium text-navy hover:bg-slate-100"
            >
              <Bell className="h-4 w-4 text-slate-700" aria-hidden="true" />
              {unreadCount > 0 && (
                <span
                  data-testid="unread-badge"
                  className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-white"
                >
                  {unreadCount}
                </span>
              )}
            </Link>
            <span className="inline-flex items-center rounded-md border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-slate-700">
              Env: {clientConfig.mode}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
