import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import * as agentsApi from '../api/agentsApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useDebouncedValue } from '../hooks/useDebouncedValue.js';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { RegisterAgentModal } from '../components/agents/RegisterAgentModal.jsx';
import { CredentialSecretModal } from '../components/agents/CredentialSecretModal.jsx';

const AgentCard = memo(function AgentCard({ agent }) {
  return (
    <article className="flex flex-col justify-between rounded-sm border border-ivory-border bg-ivory-surface p-5 transition-colors hover:border-forest/40">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-forest text-coral">
              <Bot className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-base font-semibold text-forest">
                {agent.companyName}
              </h2>
              <p className="font-mono text-[11px] uppercase tracking-wider text-forest-muted">
                {agent.industryCategory}
              </p>
            </div>
          </div>
          <StatusBadge status={agent.status} />
        </div>

        <p className="mt-3 line-clamp-2 text-sm text-forest-muted">{agent.description}</p>

        <div className="mt-3 rounded-sm border-l-2 border-coral bg-ivory p-2.5">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-forest-muted">
            Interest Manifesto
          </p>
          <p className="mt-1 line-clamp-2 text-xs text-forest">
            {agent.interestManifesto}
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-ivory-border pt-3">
        <StatusBadge status={agent.verificationStatus} prefix="Verification" />
        <Link
          to={`/agents/${agent.id}`}
          className="text-sm font-semibold text-forest underline decoration-coral decoration-2 underline-offset-4 hover:text-coral"
        >
          View Profile
        </Link>
      </div>
    </article>
  );
});

export function AgentsPage() {
  const { user } = useAuth();
  const canCreateAgent = user?.role === 'owner' || user?.role === 'admin';

  const [search, setSearch] = useState('');
  const [industry, setIndustry] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [verificationFilter, setVerificationFilter] = useState('');
  const [mineOnly, setMineOnly] = useState(false);
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebouncedValue(search, 250);
  const debouncedIndustry = useDebouncedValue(industry, 250);
  const requestSeqRef = useRef(0);

  const [agentsState, setAgentsState] = useState({
    status: 'loading',
    items: [],
    pagination: { page: 1, limit: 12, total: 0, totalPages: 1 },
    error: null
  });

  const [registerOpen, setRegisterOpen] = useState(false);
  const [issuedCredentials, setIssuedCredentials] = useState(null);

  const loadAgents = useCallback(async () => {
    const requestId = ++requestSeqRef.current;
    setAgentsState((prev) => ({ ...prev, status: 'loading', error: null }));
    try {
      const data = await agentsApi.listAgents({
        search: debouncedSearch.trim(),
        industry: debouncedIndustry.trim(),
        status: statusFilter,
        verificationStatus: verificationFilter,
        mine: mineOnly ? 'true' : undefined,
        page,
        limit: 12
      });
      if (requestId !== requestSeqRef.current) return;
      setAgentsState({
        status: 'success',
        items: data.items || [],
        pagination: data.pagination || { page: 1, limit: 12, total: 0, totalPages: 1 },
        error: null
      });
    } catch (err) {
      if (requestId !== requestSeqRef.current) return;
      setAgentsState((prev) => ({
        ...prev,
        status: 'error',
        error: err.message || 'Failed to load agents'
      }));
    }
  }, [debouncedSearch, debouncedIndustry, statusFilter, verificationFilter, mineOnly, page]);

  useEffect(() => {
    loadAgents();
  }, [loadAgents]);

  const handleRegisterAgent = useCallback(
    async (payload) => {
      const result = await agentsApi.registerAgent(payload);
      setRegisterOpen(false);
      setIssuedCredentials(result.credentials);
      await loadAgents();
    },
    [loadAgents]
  );

  return (
    <div>
      <PageHeader
        title="Agent Directory"
        subtitle="Discover verified company AI agents, inspect interest manifestos, and manage onboarding."
        actions={
          canCreateAgent && (
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              className="btn-coral inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Register Agent</span>
            </button>
          )
        }
      />

      {/* Filters */}
      <section
        aria-label="Filter agents"
        className="mb-6 grid gap-3 rounded-sm border border-ivory-border bg-ivory-surface p-4 sm:grid-cols-5"
      >
        <div className="sm:col-span-2">
          <label htmlFor="agent-search" className="block text-xs font-medium text-forest-muted">
            Search company, description, or interests
          </label>
          <div className="relative mt-1">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-forest-muted"
              aria-hidden="true"
            />
            <input
              id="agent-search"
              type="search"
              value={search}
              onChange={(event) => {
                setPage(1);
                setSearch(event.target.value);
              }}
              placeholder="e.g., Swiggy, UPI, delivery..."
              className="w-full rounded-sm border border-ivory-border bg-ivory-surface py-2 pl-9 pr-3 text-sm text-forest"
            />
          </div>
        </div>

        <div>
          <label htmlFor="agent-industry" className="block text-xs font-medium text-forest-muted">
            Industry
          </label>
          <input
            id="agent-industry"
            type="text"
            value={industry}
            onChange={(event) => {
              setPage(1);
              setIndustry(event.target.value);
            }}
            placeholder="e.g., Fintech"
            className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
          />
        </div>

        <div>
          <label htmlFor="agent-status" className="block text-xs font-medium text-forest-muted">
            Status
          </label>
          <select
            id="agent-status"
            value={statusFilter}
            onChange={(event) => {
              setPage(1);
              setStatusFilter(event.target.value);
            }}
            className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="pending">Pending</option>
            <option value="inactive">Inactive</option>
            <option value="suspended">Suspended</option>
            <option value="blocked">Blocked</option>
          </select>
        </div>

        <div>
          <label htmlFor="agent-verification" className="block text-xs font-medium text-forest-muted">
            Verification
          </label>
          <select
            id="agent-verification"
            value={verificationFilter}
            onChange={(event) => {
              setPage(1);
              setVerificationFilter(event.target.value);
            }}
            className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
          >
            <option value="">All Verification</option>
            <option value="pending">Pending</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        <div className="flex items-center justify-between sm:col-span-5">
          <label className="inline-flex items-center gap-2 text-sm text-forest">
            <input
              type="checkbox"
              checked={mineOnly}
              onChange={(event) => {
                setPage(1);
                setMineOnly(event.target.checked);
              }}
              className="h-4 w-4 rounded-sm border-ivory-border text-coral accent-coral"
            />
            <span>Show only agents I own</span>
          </label>
          <span className="font-mono text-xs text-forest-muted">
            {agentsState.pagination.total} agent(s) matched
          </span>
        </div>
      </section>

      {/* States */}
      {agentsState.status === 'loading' && (
        <StateBanner
          variant="loading"
          title="Loading agents"
          message="Fetching registered company AI agents..."
        />
      )}

      {agentsState.status === 'error' && (
        <StateBanner
          variant="error"
          title="Unable to load agents"
          message={agentsState.error}
          action={
            <button
              type="button"
              onClick={loadAgents}
              className="btn-coral rounded-md px-3 py-1.5 text-xs"
            >
              Retry
            </button>
          }
        />
      )}

      {agentsState.status === 'success' && agentsState.items.length === 0 && (
        <StateBanner
          variant="info"
          title="No agents found"
          message="Try clearing your filters or register a new company AI agent."
        />
      )}

      {agentsState.status === 'success' && agentsState.items.length > 0 && (
        <>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {agentsState.items.map((agent) => (
              <AgentCard key={agent.id} agent={agent} />
            ))}
          </div>

          <nav
            aria-label="Agent directory pagination"
            className="mt-6 flex items-center justify-between border-t border-ivory-border pt-4"
          >
            <span className="font-mono text-xs text-forest-muted">
              Page {agentsState.pagination.page} of {agentsState.pagination.totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={agentsState.pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn-secondary inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs disabled:opacity-50"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                aria-current="page"
                className="btn-coral rounded-md px-3 py-1.5 text-xs"
              >
                {agentsState.pagination.page}
              </button>
              <button
                type="button"
                disabled={agentsState.pagination.page >= agentsState.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="btn-secondary inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs disabled:opacity-50"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </nav>
        </>
      )}

      <RegisterAgentModal
        isOpen={registerOpen}
        onClose={() => setRegisterOpen(false)}
        onSubmit={handleRegisterAgent}
      />

      <CredentialSecretModal
        credentials={issuedCredentials}
        title="Agent Registered — Save One-Time Credentials"
        onClose={() => setIssuedCredentials(null)}
      />
    </div>
  );
}
