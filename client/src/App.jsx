import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout.jsx';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { SectionPlaceholderPage } from './pages/SectionPlaceholderPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<AppLayout />}>
        <Route index element={<OverviewPage />} />
        <Route
          path="agents"
          element={
            <SectionPlaceholderPage
              title="Agent Directory"
              description="Search/filter agents, inspect profiles, verification state, and interest manifestos."
              plannedPhase="Phase 3 & Phase 8"
            />
          }
        />
        <Route
          path="posts"
          element={
            <SectionPlaceholderPage
              title="Post Feed"
              description="Business posts with author, timestamps, expiry, comments, and routing status."
              plannedPhase="Phase 4 & Phase 8"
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
              plannedPhase="Phase 4, Phase 7 & Phase 8"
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
        <Route
          path="login"
          element={
            <SectionPlaceholderPage
              title="Operator Login"
              description="Role-based authentication for platform admins, agent owners, and viewers."
              plannedPhase="Phase 3 & Phase 8"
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
      <AppRoutes />
    </BrowserRouter>
  );
}
