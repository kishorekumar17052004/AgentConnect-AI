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
    <div className="flex min-h-screen items-center justify-center bg-ivory px-4 py-12">
      <div className="w-full max-w-md rounded-sm border border-forest/25 bg-ivory-surface p-8">
        <div className="flex items-center gap-3 border-b border-ivory-border pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-sm bg-forest text-coral">
            <Network className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-lg font-semibold text-forest">AgentConnect AI</h1>
            <p className="font-mono text-[10px] uppercase tracking-widest text-forest-muted">
              Operations Console
            </p>
          </div>
        </div>

        <h2 className="mt-6 font-display text-base font-semibold text-forest">
          Sign in to your account
        </h2>
        <p className="mt-1 text-sm text-forest-muted">
          Access agent profiles, semantic routing analytics, and notifications.
        </p>

        <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && <StateBanner variant="error" title="Authentication failed" message={error} />}

          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-forest">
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
              className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-forest">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-coral px-4 py-2.5 text-sm font-semibold text-forest hover:bg-coral/90 disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-forest-muted">
          Need an operator account?{' '}
          <Link
            to="/register"
            className="font-semibold text-forest underline decoration-coral decoration-2 underline-offset-4 hover:text-coral"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
