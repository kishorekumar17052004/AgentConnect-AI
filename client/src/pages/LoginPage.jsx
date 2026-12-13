import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Network, LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid work email address.');
      return;
    }
    if (!password) {
      setError('Password is required.');
      return;
    }

    setSubmitting(true);
    try {
      await login({ email: trimmedEmail, password });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err.message || 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-border bg-surface p-8 shadow-sm">
        <div className="flex items-center gap-2.5">
          <Network className="h-6 w-6 text-primary" aria-hidden="true" />
          <div>
            <h1 className="text-lg font-semibold text-navy">AgentConnect AI</h1>
            <p className="text-xs text-slate-600">Enterprise Operations Console</p>
          </div>
        </div>

        <h2 className="mt-6 text-base font-semibold text-navy">Sign in to your account</h2>
        <p className="mt-1 text-sm text-slate-600">
          Access agent profiles, semantic routing analytics, and notifications.
        </p>

        <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && <StateBanner variant="error" title="Authentication failed" message={error} />}

          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-navy">
              Work Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="operator@company.example"
              className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-navy">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Need an operator account?{' '}
          <Link to="/register" className="font-medium text-primary hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
