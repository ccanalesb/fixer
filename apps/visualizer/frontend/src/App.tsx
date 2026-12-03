import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { IdentityPage } from './pages/IdentityPage'
import { DashboardPage } from './pages/DashboardPage'
import { ImagesPage } from './pages/ImagesPage'
import { ProcessingPage } from './pages/ProcessingPage'
import { ReviewAndStartPage } from './pages/ReviewAndStartPage'
import { StackSuggestionsPage } from './pages/StackSuggestionsPage'
import { ThemeProvider } from './contexts/ThemeContext'
import { REVIEW_AND_START_ROUTE } from './constants/strings'

/** Processing, except its old Analyze tab, which is Review and start now. */
function ProcessingRoute() {
  const { search } = useLocation()
  if (new URLSearchParams(search).get('tab') === 'analyze') return <Navigate to={REVIEW_AND_START_ROUTE} replace />
  return <ProcessingPage />
}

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
            <Route path="processing" element={<ErrorBoundary><ProcessingRoute /></ErrorBoundary>} />
            <Route path="review-and-start" element={<ErrorBoundary><ReviewAndStartPage /></ErrorBoundary>} />
            <Route path="stacks/confirm" element={<ErrorBoundary><StackSuggestionsPage /></ErrorBoundary>} />
            <Route path="instagram" element={<Navigate to="/images" replace />} />
            <Route path="matching" element={<Navigate to="/processing" replace />} />
            <Route path="descriptions" element={<Navigate to={REVIEW_AND_START_ROUTE} replace />} />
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