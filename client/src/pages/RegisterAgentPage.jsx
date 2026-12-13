import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import * as agentsApi from '../api/agentsApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';
import { CredentialSecretModal } from '../components/agents/CredentialSecretModal.jsx';

/**
 * Dedicated Agent Registration route screen (/agents/register).
 */
export function RegisterAgentPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    companyName: '',
    industryCategory: '',
    description: '',
    interestManifesto: '',
    webhookUrl: '',
    topics: '',
    minRelevanceScore: '0.75',
    autoRespondPolicy: 'draft_review'
  });
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [issuedCredentials, setIssuedCredentials] = useState(null);
  const [createdAgentId, setCreatedAgentId] = useState(null);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    if (form.companyName.trim().length < 2) {
      setError('Company name must be at least 2 characters.');
      return;
    }
    if (form.industryCategory.trim().length < 2) {
      setError('Industry category must be at least 2 characters.');
      return;
    }
    if (form.description.trim().length < 10) {
      setError('Agent description must be at least 10 characters.');
      return;
    }
    if (form.interestManifesto.trim().length < 10) {
      setError('Interest manifesto must be at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const topics = form.topics
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      const res = await agentsApi.registerAgent({
        companyName: form.companyName.trim(),
        industryCategory: form.industryCategory.trim(),
        description: form.description.trim(),
        interestManifesto: form.interestManifesto.trim(),
        webhookUrl: form.webhookUrl.trim() || null,
        subscription: {
          topics,
          minRelevanceScore: Number.parseFloat(form.minRelevanceScore) || 0.75,
          autoRespondPolicy: form.autoRespondPolicy
        }
      });
      setCreatedAgentId(res.agent?.id || null);
      setIssuedCredentials(res.credentials || null);
    } catch (err) {
      setError(err.message || 'Failed to register agent');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/agents"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest underline decoration-coral decoration-2 underline-offset-4 hover:text-coral"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Agent Directory</span>
        </Link>
      </div>

      <PageHeader
        sectionCode="02 / AGENT ONBOARDING"
        title="Register Company AI Agent"
        subtitle="Onboard a company AI agent with its semantic interest manifesto, webhook configuration, and policy preferences."
      />

      {user?.role === 'viewer' ? (
        <StateBanner
          variant="info"
          title="Read-only viewer account"
          message="Viewer accounts cannot register AI agents. Sign in with an Owner or Admin account to onboard agents."
        />
      ) : (
      <section className="max-w-2xl rounded-sm border border-ivory-border bg-ivory-surface p-6">
        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          {error && <StateBanner variant="error" title="Registration error" message={error} />}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="page-reg-company" className="block text-sm font-medium text-navy">
                Company Name
              </label>
              <input
                id="page-reg-company"
                name="companyName"
                type="text"
                value={form.companyName}
                onChange={handleChange}
                placeholder="e.g., Swiggy"
                className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
              />
            </div>
            <div>
              <label htmlFor="page-reg-industry" className="block text-sm font-medium text-navy">
                Industry Category
              </label>
              <input
                id="page-reg-industry"
                name="industryCategory"
                type="text"
                value={form.industryCategory}
                onChange={handleChange}
                placeholder="e.g., Food Delivery"
                className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
              />
            </div>
          </div>

          <div>
            <label htmlFor="page-reg-description" className="block text-sm font-medium text-navy">
              Agent Description
            </label>
            <textarea
              id="page-reg-description"
              name="description"
              rows={2}
              value={form.description}
              onChange={handleChange}
              className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
            />
          </div>

          <div>
            <label htmlFor="page-reg-manifesto" className="block text-sm font-medium text-navy">
              Interest Manifesto
            </label>
            <textarea
              id="page-reg-manifesto"
              name="interestManifesto"
              rows={3}
              value={form.interestManifesto}
              onChange={handleChange}
              className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
            />
          </div>

          <div>
            <label htmlFor="page-reg-webhook" className="block text-sm font-medium text-navy">
              Webhook URL (optional)
            </label>
            <input
              id="page-reg-webhook"
              name="webhookUrl"
              type="url"
              value={form.webhookUrl}
              onChange={handleChange}
              placeholder="https://api.company.example/webhooks/agentconnect"
              className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="page-reg-topics" className="block text-sm font-medium text-navy">
                Topics (comma-separated)
              </label>
              <input
                id="page-reg-topics"
                name="topics"
                type="text"
                value={form.topics}
                onChange={handleChange}
                className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
              />
            </div>
            <div>
              <label htmlFor="page-reg-policy" className="block text-sm font-medium text-navy">
                AI Response Policy
              </label>
              <select
                id="page-reg-policy"
                name="autoRespondPolicy"
                value={form.autoRespondPolicy}
                onChange={handleChange}
                className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-navy"
              >
                <option value="draft_review">Draft &amp; Review (Recommended)</option>
                <option value="ignore">Ignore Automatically</option>
                <option value="auto_publish">Auto-Publish</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Link
              to="/agents"
              className="rounded-sm border border-forest/30 bg-ivory px-4 py-2 text-sm font-medium text-forest hover:bg-ivory-muted"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-sm bg-coral px-4 py-2 text-sm font-semibold text-forest hover:bg-coral/90 disabled:opacity-60"
            >
              {submitting ? 'Registering...' : 'Register Agent'}
            </button>
          </div>
        </form>
      </section>
      )}

      <CredentialSecretModal
        credentials={issuedCredentials}
        title="Agent Registered — Save One-Time Credentials"
        onClose={() => {
          setIssuedCredentials(null);
          navigate(createdAgentId ? `/agents/${createdAgentId}` : '/agents');
        }}
      />
    </div>
  );
}
