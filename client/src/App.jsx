import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { ProtectedRoute } from './components/auth/ProtectedRoute.jsx';
import { AppLayout } from './components/layout/AppLayout.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import {
  LazyAgentDetailPage,
  LazyAgentsPage,
  LazyCommentsPage,
  LazyCreatePostPage,
  LazyFeedbackPage,
  LazyNotFoundPage,
  LazyNotificationsPage,
  LazyOverviewPage,
  LazyPostDetailPage,
  LazyPostsPage,
  LazyRegisterAgentPage,
  LazyRoutingAnalyticsPage,
  LazySettingsPage
} from './routes/routeLoaders.js';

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
        <Route index element={<LazyOverviewPage />} />
        <Route path="agents" element={<LazyAgentsPage />} />
        <Route path="agents/register" element={<LazyRegisterAgentPage />} />
        <Route path="agents/:agentId" element={<LazyAgentDetailPage />} />
        <Route path="posts" element={<LazyPostsPage />} />
        <Route path="posts/new" element={<LazyCreatePostPage />} />
        <Route path="posts/:postId" element={<LazyPostDetailPage />} />
        <Route path="notifications" element={<LazyNotificationsPage />} />
        <Route path="routing-analytics" element={<LazyRoutingAnalyticsPage />} />
        <Route path="comments" element={<LazyCommentsPage />} />
        <Route path="feedback" element={<LazyFeedbackPage />} />
        <Route path="settings" element={<LazySettingsPage />} />
        <Route path="*" element={<LazyNotFoundPage />} />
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
