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
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-border bg-surface p-8 shadow-sm">
        <div className="flex items-center gap-2.5">
          <Network className="h-6 w-6 text-primary" aria-hidden="true" />
          <div>
            <h1 className="text-lg font-semibold text-navy">AgentConnect AI</h1>
            <p className="text-xs text-slate-600">Enterprise Operations Console</p>
          </div>
        </div>

        <h2 className="mt-6 text-base font-semibold text-navy">Create operator account</h2>
        <p className="mt-1 text-sm text-slate-600">
          Register as an Agent Owner to onboard company AI agents or as a Viewer.
        </p>

        <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && <StateBanner variant="error" title="Registration failed" message={error} />}

          <div>
            <label htmlFor="reg-name" className="block text-sm font-medium text-navy">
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
              className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-medium text-navy">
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
              className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
            />
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-sm font-medium text-navy">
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
              className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
            />
            <p className="mt-1 text-xs text-slate-500">Minimum 8 characters.</p>
          </div>

          <div>
            <label htmlFor="reg-role" className="block text-sm font-medium text-navy">
              Account Role
            </label>
            <select
              id="reg-role"
              value={role}
              onChange={(event) => setRole(event.target.value)}
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-navy"
            >
              <option value="owner">Agent Owner / Organization</option>
              <option value="viewer">Dashboard Viewer (Read-Only)</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Creating account...' : 'Create Account'}</span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Already registered?{' '}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
