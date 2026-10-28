import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * A modal asking the organizer to confirm an action. Rendered on the body so
 * it isn't clipped by the court card, and closed with Escape or a backdrop tap.
 */
export default function ConfirmDialog({
  title,
  children,
  confirmLabel = 'Confirm',
  confirmDisabled = false,
  focusConfirm = true,
  onConfirm,
  onCancel,
}) {
  const confirmRef = useRef(null);

  useEffect(() => {
    // A dialog with its own input focuses that instead (via autoFocus).
    if (focusConfirm) confirmRef.current?.focus();
    // Stop the page scrolling behind the dialog on phones.
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  return createPortal(
    <div className="dialog-backdrop" onClick={onCancel}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="confirm-dialog-title">{title}</h2>
        {children}
        <div className="dialog-actions">
          <button type="button" className="ghost" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            ref={confirmRef}
            onClick={onConfirm}
            disabled={confirmDisabled}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
