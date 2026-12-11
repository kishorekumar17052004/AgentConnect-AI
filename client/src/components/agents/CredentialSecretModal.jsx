import { useState } from 'react';
import { Check, Copy, KeyRound, ShieldAlert, X } from 'lucide-react';

function CopyField({ label, value }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in non-secure/test contexts
    }
  };

  return (
    <div className="rounded-md border border-border bg-canvas p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          {label}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-xs font-medium text-navy hover:bg-slate-50"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <code className="mt-2 block break-all font-mono text-xs text-navy">{value}</code>
    </div>
  );
}

/**
 * One-time display modal for newly generated or rotated agent credentials.
 */
export function CredentialSecretModal({ credentials, title, onClose }) {
  if (!credentials) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="credential-modal-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-border bg-surface p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2 id="credential-modal-title" className="text-base font-semibold text-navy">
              {title || 'One-Time Agent Credentials'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close credentials modal"
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-navy"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex items-start gap-2.5 rounded-md border border-warning/30 bg-amber-50 p-3 text-xs text-warning">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Store these credentials securely now. Raw API keys and webhook secrets are
            hashed server-side and cannot be displayed again once you close this window.
          </p>
        </div>

        <div className="mt-4 space-y-3">
          {credentials.apiKey && <CopyField label="Agent API Key" value={credentials.apiKey} />}
          {credentials.webhookSecret && (
            <CopyField label="Webhook Signing Secret" value={credentials.webhookSecret} />
          )}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            I Have Saved These Credentials
          </button>
        </div>
      </div>
    </div>
  );
}
