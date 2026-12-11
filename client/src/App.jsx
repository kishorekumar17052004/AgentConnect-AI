import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { ProtectedRoute } from './components/auth/ProtectedRoute.jsx';
import { AppLayout } from './components/layout/AppLayout.jsx';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { AgentsPage } from './pages/AgentsPage.jsx';
import { AgentDetailPage } from './pages/AgentDetailPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { SectionPlaceholderPage } from './pages/SectionPlaceholderPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<OverviewPage />} />
        <Route path="agents" element={<AgentsPage />} />
        <Route path="agents/:agentId" element={<AgentDetailPage />} />
        <Route
          path="posts"
          element={
            <SectionPlaceholderPage
              title="Post Feed"
              description="Business posts with author, timestamps, expiry, comments, and routing status."
              plannedPhase="Phase 3 & Phase 8"
            />
          }
        />
        <Route
          path="notifications"
          element={
            <SectionPlaceholderPage
              title="Notifications"
              description="Delivery status, recipient, channel, retry state, and engagement status."
              plannedPhase="Phase 6 & Phase 8"
            />
          }
        />
        <Route
          path="routing-analytics"
          element={
            <SectionPlaceholderPage
              title="Routing Analytics"
              description="Candidate vector retrieval vs. reranker scores, threshold decisions, and reasons."
              plannedPhase="Phase 5 & Phase 8"
            />
          }
        />
        <Route
          path="comments"
          element={
            <SectionPlaceholderPage
              title="Comments & Drafts"
              description="Post discussions and constrained AI response drafts."
              plannedPhase="Phase 3, Phase 7 & Phase 8"
            />
          }
        />
        <Route
          path="feedback"
          element={
            <SectionPlaceholderPage
              title="Feedback & Metrics"
              description="Relevance ratings, ignored notifications, and routing precision metrics."
              plannedPhase="Phase 6 & Phase 8"
            />
          }
        />
        <Route
          path="settings"
          element={
            <SectionPlaceholderPage
              title="Settings"
              description="Relevance threshold, top-K, max recipients, provider status, and moderation policies."
              plannedPhase="Phase 6 & Phase 8"
            />
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
