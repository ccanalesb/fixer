import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { RediscoverPage } from './pages/RediscoverPage'
import { DashboardPage } from './pages/DashboardPage'
import { PhotosPage } from './pages/PhotosPage'
import { IdentityRedirect, ImagesRedirect, ProcessingRoute } from './routes/legacyRedirects'
import { StackSuggestionsPage } from './pages/StackSuggestionsPage'
import { ThemeProvider } from './contexts/ThemeContext'

function App() {
  return (
    <ThemeProvider>
      <Router>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<ErrorBoundary><DashboardPage /></ErrorBoundary>} />
            <Route path="photos" element={<ErrorBoundary><PhotosPage /></ErrorBoundary>} />
            <Route path="images" element={<ImagesRedirect />} />
            <Route path="search" element={<Navigate to="/photos" replace />} />
            <Route path="analytics" element={<Navigate to="/photos" replace />} />
            <Route path="rediscover" element={<ErrorBoundary><RediscoverPage /></ErrorBoundary>} />
            <Route path="identity" element={<IdentityRedirect />} />
            <Route path="processing" element={<ErrorBoundary><ProcessingRoute /></ErrorBoundary>} />
            <Route path="stacks/confirm" element={<ErrorBoundary><StackSuggestionsPage /></ErrorBoundary>} />
            <Route path="instagram" element={<Navigate to="/photos" replace />} />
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