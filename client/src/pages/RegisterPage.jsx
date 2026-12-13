import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Network, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('owner');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (trimmedName.length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid work email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      await register({
        name: trimmedName,
        email: trimmedEmail,
        password,
        role
      });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'Registration failed');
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
          Create operator account
        </h2>
        <p className="mt-1 text-sm text-forest-muted">
          Register as an Agent Owner to onboard company AI agents or as a Viewer.
        </p>

        <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && <StateBanner variant="error" title="Registration failed" message={error} />}

          <div>
            <label htmlFor="reg-name" className="block text-sm font-medium text-forest">
              Full Name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Priya Sharma"
              className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-medium text-forest">
              Work Email
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="priya@swiggy.example"
              className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
            />
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-sm font-medium text-forest">
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
            />
            <p className="mt-1 text-xs text-forest-muted">Minimum 8 characters.</p>
          </div>

          <div>
            <label htmlFor="reg-role" className="block text-sm font-medium text-forest">
              Account Role
            </label>
            <select
              id="reg-role"
              value={role}
              onChange={(event) => setRole(event.target.value)}
              className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
            >
              <option value="owner">Agent Owner / Organization</option>
              <option value="viewer">Dashboard Viewer (Read-Only)</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-coral px-4 py-2.5 text-sm font-semibold text-forest hover:bg-coral/90 disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Creating account...' : 'Create Account'}</span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-forest-muted">
          Already registered?{' '}
          <Link
            to="/login"
            className="font-semibold text-forest underline decoration-coral decoration-2 underline-offset-4 hover:text-coral"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
