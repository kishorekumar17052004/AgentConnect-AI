import { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

/**
 * Accessible three-colour confirmation dialog (Forest Ink for destructive confirmation, Signal Coral for primary confirm).
 */
export function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  isSubmitting = false,
  onConfirm,
  onCancel
}) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onCancel]);

  if (!isOpen) return null;

  /* bg-danger resolves strictly to Forest Ink (#20251F) via --color-danger */
  const confirmClasses =
    variant === 'danger'
      ? 'bg-danger text-ivory hover:bg-forest-hover font-semibold'
      : 'bg-coral text-forest hover:bg-coral/90 font-semibold';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md rounded-sm border border-forest/30 bg-ivory-surface p-6 shadow-xl">
        <div className="mb-2 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-forest-muted">
            <span className="h-1.5 w-1.5 bg-coral" aria-hidden="true" />
            Confirmation Required
          </span>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Close confirmation dialog"
            className="rounded-sm p-1 text-forest-muted hover:bg-ivory-muted hover:text-forest"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-start gap-2.5 border-t border-ivory-border pt-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-coral" aria-hidden="true" />
          <div>
            <h2 id="confirm-modal-title" className="font-display text-lg font-semibold text-forest">
              {title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-forest-muted">{message}</p>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2 border-t border-ivory-border pt-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="rounded-sm border border-forest/30 bg-ivory px-4 py-2 font-mono text-xs font-medium uppercase tracking-wider text-forest hover:bg-ivory-muted"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className={`rounded-sm px-4 py-2 font-mono text-xs uppercase tracking-wider disabled:opacity-60 ${confirmClasses}`}
          >
            {isSubmitting ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
