import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Server, Database, ShieldCheck } from 'lucide-react';
import { fetchHealthStatus } from '../api/healthApi.js';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';
import { clientConfig } from '../config/env.js';

/**
 * Console overview showing real-time API & MongoDB health telemetry.
 */
export function OverviewPage() {
  const [state, setState] = useState({
    status: 'loading',
    data: null,
    error: null
  });

  const checkHealth = useCallback(async () => {
    setState((prev) => ({ ...prev, status: 'loading', error: null }));
    try {
      const data = await fetchHealthStatus();
      setState({ status: 'success', data, error: null });
    } catch (err) {
      setState({
        status: 'error',
        data: null,
        error: err.message || 'Unable to reach backend health endpoint'
      });
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  return (
    <div>
      <PageHeader
        title="Operations Overview"
        subtitle="Platform connectivity, API readiness, and phase implementation status."
        actions={
          <button
            type="button"
            onClick={checkHealth}
            className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-navy hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Refresh Health</span>
          </button>
        }
      />

      <div className="space-y-6">
        {state.status === 'loading' && (
          <StateBanner
            variant="loading"
            title="Checking backend health"
            message={`Connecting to ${clientConfig.apiBaseUrl}/health...`}
          />
        )}

        {state.status === 'error' && (
          <StateBanner
            variant="error"
            title="Backend health check failed"
            message={state.error}
          />
        )}

        {state.status === 'success' && state.data && (
          <StateBanner
            variant="success"
            title="API and database connected"
            message={`Service ${state.data.service} responded in ${state.data.environment} mode (status: ${state.data.status}).`}
          />
        )}

        <section aria-label="System telemetry" className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-border bg-surface p-5">
            <div className="flex items-center gap-2 text-slate-600">
              <Server className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-sm font-medium">API Endpoint</h2>
            </div>
            <p className="mt-2 break-all text-sm font-semibold text-navy">
              {clientConfig.apiBaseUrl}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Status:{' '}
              <span className="font-medium text-navy">
                {state.status === 'success'
                  ? state.data?.status
                  : state.status === 'loading'
                    ? 'Checking'
                    : 'Unavailable'}
              </span>
            </p>
          </div>

          <div className="rounded-lg border border-border bg-surface p-5">
            <div className="flex items-center gap-2 text-slate-600">
              <Database className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-sm font-medium">MongoDB Atlas</h2>
            </div>
            <p className="mt-2 text-sm font-semibold text-navy">
              {state.data?.database?.status || (state.status === 'loading' ? 'Checking...' : 'Not connected')}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Mongoose state code: {state.data?.database?.readyState ?? '—'}
            </p>
          </div>

          <div className="rounded-lg border border-border bg-surface p-5">
            <div className="flex items-center gap-2 text-slate-600">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-sm font-medium">Foundation Phase</h2>
            </div>
            <p className="mt-2 text-sm font-semibold text-navy">Phase 1 Active</p>
            <p className="mt-1 text-xs text-slate-500">
              Core layout, routing, config validation, logging, and health checks ready.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
