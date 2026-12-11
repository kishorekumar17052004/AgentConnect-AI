import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { StateBanner } from '../common/StateBanner.jsx';

/**
 * Protects authenticated console routes and optional role-restricted views.
 */
export function ProtectedRoute({ children, allowedRoles = null }) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="mx-auto mt-12 max-w-md px-4">
        <StateBanner
          variant="loading"
          title="Verifying session"
          message="Checking your authentication credentials..."
        />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto mt-8 max-w-xl px-4">
        <StateBanner
          variant="error"
          title="Access denied"
          message="Your current role does not have permission to view this page."
        />
      </div>
    );
  }

  return children;
}
