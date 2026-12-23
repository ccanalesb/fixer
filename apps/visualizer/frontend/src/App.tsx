import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { RediscoverPage } from './pages/RediscoverPage'
import { DashboardPage } from './pages/DashboardPage'
import { CullPage } from './pages/CullPage'
import { DecidePage } from './pages/DecidePage'
import { DescribePage } from './pages/DescribePage'
import { DeliverPage } from './pages/DeliverPage'
import { ReviewAndStartPage } from './pages/ReviewAndStartPage'
import { IdentityRedirect, ImagesRedirect, ProcessingRoute, PhotosRedirect } from './routes/legacyRedirects'
import { StackSuggestionsPage } from './pages/StackSuggestionsPage'
import { ActivityPage } from './pages/ActivityPage'
import { RunResultPage } from './pages/RunResultPage'
import { SettingsPage } from './pages/SettingsPage'
import { CriteriaPage } from './pages/CriteriaPage'
import { ThemeProvider } from './contexts/ThemeContext'
import { AI_HELPERS_ROUTE, REVIEW_AND_START_ROUTE } from './constants/strings'
import { AiHelpersPage } from './pages/AiHelpersPage'

function App() {
  return (
    <ThemeProvider>
      <Router>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<ErrorBoundary><DashboardPage /></ErrorBoundary>} />
            <Route path="cull" element={<ErrorBoundary><CullPage /></ErrorBoundary>} />
            <Route path="decide" element={<ErrorBoundary><DecidePage /></ErrorBoundary>} />
            <Route path="describe" element={<ErrorBoundary><DescribePage /></ErrorBoundary>} />
            <Route path="deliver" element={<ErrorBoundary><DeliverPage /></ErrorBoundary>} />
            <Route path="photos" element={<PhotosRedirect />} />
            <Route path="images" element={<ImagesRedirect />} />
            <Route path="search" element={<Navigate to="/decide" replace />} />
            <Route path="analytics" element={<Navigate to="/decide" replace />} />
            <Route path="rediscover" element={<ErrorBoundary><RediscoverPage /></ErrorBoundary>} />
            <Route path="identity" element={<IdentityRedirect />} />
            <Route path="criteria" element={<ErrorBoundary><CriteriaPage /></ErrorBoundary>} />
            <Route path="processing" element={<ProcessingRoute />} />
            <Route path="review-and-start" element={<ErrorBoundary><ReviewAndStartPage /></ErrorBoundary>} />
            <Route path="stacks/confirm" element={<ErrorBoundary><StackSuggestionsPage /></ErrorBoundary>} />
            <Route path="instagram" element={<Navigate to="/decide" replace />} />
            <Route path="matching" element={<Navigate to="/criteria" replace />} />
            <Route path="descriptions" element={<Navigate to={REVIEW_AND_START_ROUTE} replace />} />
            <Route path="ai-helpers" element={<ErrorBoundary><AiHelpersPage /></ErrorBoundary>} />
            <Route path="activity" element={<ErrorBoundary><ActivityPage /></ErrorBoundary>} />
            <Route path="activity/:runId" element={<ErrorBoundary><RunResultPage /></ErrorBoundary>} />
            <Route path="settings" element={<ErrorBoundary><SettingsPage /></ErrorBoundary>} />
            <Route path="jobs" element={<Navigate to="/activity" replace />} />
            <Route
              path="providers"
              element={<Navigate to={AI_HELPERS_ROUTE} replace />}
            />
          </Route>
        </Routes>
      </Router>
    </ThemeProvider>
  )
}

export default App