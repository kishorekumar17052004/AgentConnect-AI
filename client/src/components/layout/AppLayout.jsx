import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, Network, LogOut, UserCircle2, Bell } from 'lucide-react';
import { PRIMARY_NAV_ITEMS } from './navigation.js';
import { clientConfig } from '../../config/env.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { tokenStorage } from '../../api/client.js';
import { getUnreadCount } from '../../api/notificationsApi.js';
import { createNotificationSocket } from '../../api/socketClient.js';

function NavList({ onNavigate }) {
  return (
    <nav aria-label="Primary navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      {PRIMARY_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center justify-between gap-3 rounded-sm border-l-2 px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'border-coral bg-forest-hover text-white font-semibold'
                  : 'border-transparent text-white/85 hover:bg-forest-hover hover:text-white'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${isActive ? 'text-coral' : 'text-white/85'}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
                {isActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-coral" aria-hidden="true" />
                )}
              </>
            )}
          </NavLink>
        );
      })}
    </nav>
  );
}

function SidebarFooter({ user, onLogout }) {
  return (
    <div className="shrink-0 border-t border-white/15 p-3">
      {user && (
        <div className="mb-2 flex items-center gap-2.5 rounded-sm border border-white/15 bg-forest-elevated px-3 py-2">
          <UserCircle2 className="h-5 w-5 shrink-0 text-coral" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">{user.name}</p>
            <p className="font-mono text-[10px] uppercase tracking-wider text-white/75">
              {user.role}
            </p>
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={onLogout}
        className="flex w-full items-center gap-3 rounded-sm px-3 py-2 text-sm font-medium text-white/90 transition-colors hover:bg-forest-hover hover:text-white"
      >
        <LogOut className="h-4 w-4 shrink-0 text-white/90" aria-hidden="true" />
        <span>Sign Out</span>
      </button>
    </div>
  );
}

/**
 * Enterprise application shell (Chocolate Brown #4B2E24, Soft Ivory #F6F7ED, Light Grey #F4F4F4, White #FFFFFF, Signal Coral #F06B45).
 */
export function AppLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileNavOpen]);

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
    <div className="min-h-screen overflow-x-clip bg-ivory text-forest lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-forest-elevated bg-forest text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-hidden">
        <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-white/15 px-5">
          <Network className="h-6 w-6 text-coral" aria-hidden="true" />
          <div>
            <p className="font-display text-sm font-semibold tracking-tight text-white">
              {clientConfig.appName}
            </p>
            <p className="font-mono text-[10px] uppercase tracking-widest text-white/70">
              Operations Console
            </p>
          </div>
        </div>
        <NavList />
        <SidebarFooter user={user} onLogout={handleLogout} />
      </aside>

      {/* Mobile navigation drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-forest/70"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex h-full max-h-screen w-64 flex-col overflow-hidden border-r border-forest-elevated bg-forest text-white">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/15 px-5">
              <div className="flex items-center gap-2">
                <Network className="h-5 w-5 text-coral" aria-hidden="true" />
                <span className="font-display text-sm font-semibold text-white">
                  {clientConfig.appName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-sm p-1.5 text-white/85 hover:bg-forest-hover hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <NavList onNavigate={() => setMobileNavOpen(false)} />
            <SidebarFooter user={user} onLogout={handleLogout} />
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col bg-ivory">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between border-b border-ivory-border bg-ivory-surface px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              className="rounded-sm border border-forest/30 bg-ivory p-2 text-forest hover:bg-ivory-muted lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-sm font-medium text-forest-muted">
              B2B Agent Network &amp; Semantic Relevance Routing
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              to="/notifications"
              aria-label={
                unreadCount > 0
                  ? `Notification center (${unreadCount} unread)`
                  : 'Notification center'
              }
              className="relative inline-flex items-center gap-1.5 rounded-sm border border-forest/25 bg-ivory px-2.5 py-1.5 text-xs font-medium text-forest hover:bg-ivory-muted"
            >
              <Bell className="h-4 w-4 text-forest" aria-hidden="true" />
              {unreadCount > 0 && (
                <span
                  data-testid="unread-badge"
                  className="inline-flex min-w-[1.25rem] items-center justify-center rounded-sm bg-coral px-1.5 py-0.5 font-mono text-[11px] font-semibold text-forest"
                >
                  {unreadCount}
                </span>
              )}
            </Link>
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
