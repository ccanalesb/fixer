import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { IdentityPage } from './pages/IdentityPage'
import { DashboardPage } from './pages/DashboardPage'
import { ImagesPage } from './pages/ImagesPage'
import { ProcessingPage } from './pages/ProcessingPage'
import { StackSuggestionsPage } from './pages/StackSuggestionsPage'
import { ActivityPage } from './pages/ActivityPage'
import { RunResultPage } from './pages/RunResultPage'
import { ThemeProvider } from './contexts/ThemeContext'

function App() {
  return (
    <ThemeProvider>
      <Router>
        <Routes>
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
            <Route path="activity" element={<ErrorBoundary><ActivityPage /></ErrorBoundary>} />
            <Route path="activity/:runId" element={<ErrorBoundary><RunResultPage /></ErrorBoundary>} />
            <Route path="jobs" element={<Navigate to="/activity" replace />} />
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