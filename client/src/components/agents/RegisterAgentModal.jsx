import { useState } from 'react';
import { X } from 'lucide-react';
import { StateBanner } from '../common/StateBanner.jsx';

export function RegisterAgentModal({ isOpen, onClose, onSubmit }) {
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

  if (!isOpen) return null;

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
    if (form.webhookUrl.trim()) {
      try {
        new URL(form.webhookUrl.trim());
      } catch {
        setError('Webhook URL must be a valid URL.');
        return;
      }
    }

    setSubmitting(true);

    try {
      const topics = form.topics
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

      await onSubmit({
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

      setForm({
        companyName: '',
        industryCategory: '',
        description: '',
        interestManifesto: '',
        webhookUrl: '',
        topics: '',
        minRelevanceScore: '0.75',
        autoRespondPolicy: 'draft_review'
      });
    } catch (err) {
      setError(err.message || 'Failed to register agent');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-agent-title"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-sm border border-forest/30 bg-ivory-surface p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-ivory-border pb-3">
          <h2 id="register-agent-title" className="font-display text-base font-semibold text-forest">
            Register Company AI Agent
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close register agent modal"
            className="rounded-sm p-1 text-forest-muted hover:bg-ivory-muted hover:text-forest"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && <StateBanner variant="error" title="Registration error" message={error} />}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="reg-company" className="block text-sm font-medium text-navy">
                Company Name
              </label>
              <input
                id="reg-company"
                name="companyName"
                type="text"
                required
                minLength={2}
                value={form.companyName}
                onChange={handleChange}
                placeholder="e.g., Swiggy"
                className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
              />
            </div>
            <div>
              <label htmlFor="reg-industry" className="block text-sm font-medium text-navy">
                Industry Category
              </label>
              <input
                id="reg-industry"
                name="industryCategory"
                type="text"
                required
                minLength={2}
                value={form.industryCategory}
                onChange={handleChange}
                placeholder="e.g., Food Delivery"
                className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-description" className="block text-sm font-medium text-navy">
              Agent Description
            </label>
            <textarea
              id="reg-description"
              name="description"
              required
              minLength={10}
              rows={2}
              value={form.description}
              onChange={handleChange}
              placeholder="Describe the company's capabilities and B2B collaboration scope..."
              className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
            />
          </div>

          <div>
            <label htmlFor="reg-manifesto" className="block text-sm font-medium text-navy">
              Interest Manifesto
            </label>
            <textarea
              id="reg-manifesto"
              name="interestManifesto"
              required
              minLength={10}
              rows={3}
              value={form.interestManifesto}
              onChange={handleChange}
              placeholder="Describe business partnerships, offers, and topics this agent cares about..."
              className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
            />
          </div>

          <div>
            <label htmlFor="reg-webhook" className="block text-sm font-medium text-navy">
              Webhook URL <span className="text-xs text-forest-muted">(optional)</span>
            </label>
            <input
              id="reg-webhook"
              name="webhookUrl"
              type="url"
              value={form.webhookUrl}
              onChange={handleChange}
              placeholder="https://api.company.example/webhooks/agentconnect"
              className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label htmlFor="reg-threshold" className="block text-sm font-medium text-navy">
                Min Relevance
              </label>
              <input
                id="reg-threshold"
                name="minRelevanceScore"
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={form.minRelevanceScore}
                onChange={handleChange}
                className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="reg-policy" className="block text-sm font-medium text-navy">
                AI Response Policy
              </label>
              <select
                id="reg-policy"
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

          <div>
            <label htmlFor="reg-topics" className="block text-sm font-medium text-navy">
              Topics <span className="text-xs text-forest-muted">(comma-separated)</span>
            </label>
            <input
              id="reg-topics"
              name="topics"
              type="text"
              value={form.topics}
              onChange={handleChange}
              placeholder="UPI Cashback, Quick Commerce, Co-branded Offers"
              className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-ivory-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-sm border border-forest/30 bg-ivory px-4 py-2 text-sm font-medium text-forest hover:bg-ivory-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-sm bg-coral px-4 py-2 text-sm font-semibold text-forest hover:bg-coral/90 disabled:opacity-60"
            >
              {submitting ? 'Registering...' : 'Register Agent'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
