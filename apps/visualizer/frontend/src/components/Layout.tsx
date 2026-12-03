import { Outlet, NavLink } from 'react-router-dom';
import { BackendConnectivityBanner } from './BackendConnectivityBanner';
import { ThemeToggle } from './ui/ThemeToggle';
import { ActivityIndicator } from './activity/ActivityIndicator';
import { RunFinishNotice } from './activity/RunFinishNotice';
import { useBackendSocket } from '../hooks/useBackendSocket';
import {
  AI_HELPERS_ROUTE,
  APP_TITLE,
  CRITERIA_ROUTE,
  NAV_AI_HELPERS,
  NAV_CRITERIA,
  NAV_INSIGHTS,
  NAV_PHOTOS,
  NAV_REDISCOVER,
  REDISCOVER_ROUTE,
  NAV_SETTINGS,
  SETTINGS_ROUTE,
} from '../constants/strings';

export function Layout() {
  useBackendSocket();
  const navItems = [
    { to: '/', label: NAV_INSIGHTS, exact: true },
    { to: '/photos', label: NAV_PHOTOS },
    { to: CRITERIA_ROUTE, label: NAV_CRITERIA },
    { to: REDISCOVER_ROUTE, label: NAV_REDISCOVER },
  ];

  return (
    <div className="min-h-screen bg-bg transition-colors duration-200">
      <BackendConnectivityBanner />
      <header className="sticky top-0 z-50 bg-bg border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center space-x-8">
              <h1 className="text-lg font-semibold text-text">{APP_TITLE}</h1>

              <nav className="hidden md:flex items-center space-x-1">
                {navItems.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.exact}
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

            <div className="flex items-center gap-3">
              <ActivityIndicator />
              <NavLink
                to={AI_HELPERS_ROUTE}
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-base text-sm font-medium transition-all duration-150
                  ${isActive ? 'bg-accent-light text-accent font-semibold' : 'text-text-secondary hover:bg-surface hover:text-text'}`
                }
              >
                {NAV_AI_HELPERS}
              </NavLink>
              <NavLink
                to={SETTINGS_ROUTE}
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-base text-sm font-medium transition-all duration-150 ${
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
          <nav className="px-4 py-2 flex overflow-x-auto space-x-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.exact}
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
