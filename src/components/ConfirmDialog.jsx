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
  cancelLabel = 'Cancel',
  confirmDisabled = false,
  focusConfirm = true,
  danger = false,
  onConfirm,
  onCancel,
}) {
  const confirmRef = useRef(null);
  const cancelRef = useRef(null);

  useEffect(() => {
    // Destructive dialogs start on Cancel so Enter can't delete by accident.
    // A dialog with its own input focuses that instead (via autoFocus).
    if (danger) cancelRef.current?.focus();
    else if (focusConfirm) confirmRef.current?.focus();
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
          {/* A null cancelLabel leaves just the one button. */}
          {cancelLabel && (
            <button type="button" className="ghost" ref={cancelRef} onClick={onCancel}>
              {cancelLabel}
            </button>
          )}
          <button
            type="button"
            ref={confirmRef}
            className={danger ? 'danger' : undefined}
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
