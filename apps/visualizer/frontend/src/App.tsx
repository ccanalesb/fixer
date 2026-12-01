import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { IdentityPage } from './pages/IdentityPage'
import { DashboardPage } from './pages/DashboardPage'
import { ImagesPage } from './pages/ImagesPage'
import { ProcessingPage } from './pages/ProcessingPage'
import { StackSuggestionsPage } from './pages/StackSuggestionsPage'
import { ThemeProvider } from './contexts/ThemeContext'
import { NavigationPrototypePage } from './pages/prototype-navigation/NavigationPrototypePage'
import { FirstUsePrototypePage } from './pages/prototype-first-use/FirstUsePrototypePage'

function App() {
  return (
    <ThemeProvider>
      <Router>
        <Routes>
          {import.meta.env.DEV && (
            <Route path="/prototype/navigation" element={<NavigationPrototypePage />} />
          )}
          {import.meta.env.DEV && (
            <Route path="/prototype/first-use" element={<FirstUsePrototypePage />} />
          )}
          <Route path="/" element={<Layout />}>
            <Route index element={<ErrorBoundary><DashboardPage /></ErrorBoundary>} />
            <Route path="images" element={<ErrorBoundary><ImagesPage /></ErrorBoundary>} />
            <Route path="search" element={<Navigate to="/images" replace />} />
            <Route path="analytics" element={<Navigate to="/images" replace />} />
            <Route path="identity" element={<ErrorBoundary><IdentityPage /></ErrorBoundary>} />
            <Route path="processing" element={<ErrorBoundary><ProcessingPage /></ErrorBoundary>} />
            <Route path="stacks/confirm" element={<ErrorBoundary><StackSuggestionsPage /></ErrorBoundary>} />
            <Route path="instagram" element={<Navigate to="/images" replace />} />
            <Route path="matching" element={<Navigate to="/processing" replace />} />
            <Route
              path="descriptions"
              element={<Navigate to={{ pathname: '/processing', search: '?tab=analyze' }} replace />}
            />
            <Route path="jobs" element={<Navigate to={{ pathname: '/processing', search: '?tab=jobs' }} replace />} />
            <Route
              path="providers"
              element={<Navigate to={{ pathname: '/processing', search: '?tab=providers' }} replace />}
            />
          </Route>
        </Routes>
      </Router>
    </ThemeProvider>
  )
}

export default App