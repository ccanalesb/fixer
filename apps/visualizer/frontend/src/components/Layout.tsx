import { Outlet, NavLink } from 'react-router-dom';
import { BackendConnectivityBanner } from './BackendConnectivityBanner';
import { ThemeToggle } from './ui/ThemeToggle';
import { ActivityIndicator } from './activity/ActivityIndicator';
import { RunFinishNotice } from './activity/RunFinishNotice';
import { useBackendSocket } from '../hooks/useBackendSocket';
import {
  AI_HELPERS_ROUTE,
  APP_TITLE,
  NAV_AI_HELPERS,
  NAV_CULL,
  NAV_DECIDE,
  NAV_DESCRIBE,
  NAV_DELIVER,
  NAV_REDISCOVER,
  REDISCOVER_ROUTE,
  NAV_SETTINGS,
  SETTINGS_ROUTE,
  CULL_ROUTE,
  DECIDE_ROUTE,
  DESCRIBE_ROUTE,
  DELIVER_ROUTE,
} from '../constants/strings';

export function Layout() {
  useBackendSocket();
  // ADR-0024: four pipeline modules in order, over a constant Library.
  const navItems = [
    { to: CULL_ROUTE, label: NAV_CULL },
    { to: DECIDE_ROUTE, label: NAV_DECIDE },
    { to: DESCRIBE_ROUTE, label: NAV_DESCRIBE },
    { to: DELIVER_ROUTE, label: NAV_DELIVER },
  ];

  return (
    <div className="min-h-screen bg-bg transition-colors duration-200">
      <BackendConnectivityBanner />
      <header className="sticky top-0 z-50 bg-bg border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
            <div className="flex min-w-0 items-center space-x-8">
              <h1 className="shrink-0 text-lg font-semibold text-text">{APP_TITLE}</h1>

              <nav className="hidden md:flex items-center space-x-1">
                {navItems.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end
                    className={({ isActive }) =>
                      `px-3 py-1.5 rounded-base text-sm font-medium transition-all duration-150
                      ${isActive
                        ? 'bg-accent text-white shadow-sm font-semibold'
                        : 'text-text-secondary hover:bg-surface hover:text-text'}`
                    }
                    style={({ isActive }) =>
                      isActive ? { backgroundColor: 'var(--color-accent)', color: 'white' } : undefined
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
              </nav>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:gap-x-3">
              <ActivityIndicator />
              <NavLink
                to={REDISCOVER_ROUTE}
                className={({ isActive }) =>
                  `px-2 py-1.5 rounded-base text-sm font-medium transition-all duration-150 sm:px-3
                  ${isActive ? 'bg-accent-light text-accent font-semibold' : 'text-text-secondary hover:bg-surface hover:text-text'}`
                }
              >
                {NAV_REDISCOVER}
              </NavLink>
              <NavLink
                to={AI_HELPERS_ROUTE}
                className={({ isActive }) =>
                  `px-2 py-1.5 rounded-base text-sm font-medium transition-all duration-150 sm:px-3
                  ${isActive ? 'bg-accent-light text-accent font-semibold' : 'text-text-secondary hover:bg-surface hover:text-text'}`
                }
              >
                {NAV_AI_HELPERS}
              </NavLink>
              <NavLink
                to={SETTINGS_ROUTE}
                className={({ isActive }) =>
                  `px-2 py-1.5 rounded-base text-sm font-medium transition-all duration-150 sm:px-3 ${
                    isActive ? 'bg-surface text-text font-semibold' : 'text-text-secondary hover:bg-surface hover:text-text'
                  }`
                }
              >
                {NAV_SETTINGS}
              </NavLink>
              <ThemeToggle />
            </div>
          </div>
        </div>

        <div className="md:hidden border-t border-border">
          <nav className="flex items-center overflow-x-auto px-4 py-2 space-x-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-base text-sm font-medium whitespace-nowrap transition-all
                  ${isActive
                    ? 'bg-accent text-white shadow-sm font-semibold'
                    : 'text-text-secondary hover:bg-surface hover:text-text'}`
                }
                style={({ isActive }) =>
                  isActive ? { backgroundColor: 'var(--color-accent)', color: 'white' } : undefined
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Outlet />
      </main>
      <RunFinishNotice />
    </div>
  );
}
