import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { ProtectedRoute } from './components/auth/ProtectedRoute.jsx';
import { AppLayout } from './components/layout/AppLayout.jsx';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { AgentsPage } from './pages/AgentsPage.jsx';
import { RegisterAgentPage } from './pages/RegisterAgentPage.jsx';
import { AgentDetailPage } from './pages/AgentDetailPage.jsx';
import { PostsPage } from './pages/PostsPage.jsx';
import { CreatePostPage } from './pages/CreatePostPage.jsx';
import { PostDetailPage } from './pages/PostDetailPage.jsx';
import { CommentsPage } from './pages/CommentsPage.jsx';
import { NotificationsPage } from './pages/NotificationsPage.jsx';
import { RoutingAnalyticsPage } from './pages/RoutingAnalyticsPage.jsx';
import { FeedbackPage } from './pages/FeedbackPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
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
        <Route path="agents/register" element={<RegisterAgentPage />} />
        <Route path="agents/:agentId" element={<AgentDetailPage />} />
        <Route path="posts" element={<PostsPage />} />
        <Route path="posts/new" element={<CreatePostPage />} />
        <Route path="posts/:postId" element={<PostDetailPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="routing-analytics" element={<RoutingAnalyticsPage />} />
        <Route path="comments" element={<CommentsPage />} />
        <Route path="feedback" element={<FeedbackPage />} />
        <Route path="settings" element={<SettingsPage />} />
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
