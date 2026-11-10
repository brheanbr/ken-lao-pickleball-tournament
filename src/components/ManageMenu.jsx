import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * The organizer's "Manage" button for an event: the less frequent actions
 * (`items`: { id, label, note, onSelect, danger }) in a menu, so the event
 * bar keeps only the next step in view. A drop-down under the button on
 * wider screens and a sheet from the bottom on phones. Rendered on the body
 * so the event bar can't clip it.
 */
export default function ManageMenu({ items }) {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();

  const close = (refocus = true) => {
    setIsOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  // Lines the drop-down up with the button's right edge.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setPosition({ top: rect.bottom + 8, right: Math.max(8, window.innerWidth - rect.right) });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    menuRef.current?.querySelector('button')?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    // The drop-down is placed once, so it closes rather than drift on scroll.
    const onMove = () => close(false);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (items.length === 0) return null;

  return (
    <>
      <button
        ref={buttonRef}
        className="ghost small manage-button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onClick={() => (isOpen ? close() : setIsOpen(true))}
      >
        Manage
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {isOpen &&
        createPortal(
          <div className="manage-layer">
            <div className="manage-backdrop" onClick={() => close()} />
            <div
              id={menuId}
              ref={menuRef}
              className="manage-menu"
              role="menu"
              aria-label="Manage event"
              style={position ?? undefined}
            >
              <p className="manage-title" aria-hidden="true">
                Manage event
              </p>
              {items.map((item) => (
                <button
                  key={item.id}
                  role="menuitem"
                  className={item.danger ? 'manage-item danger' : 'manage-item'}
                  aria-label={item.label}
                  aria-describedby={item.note ? `${menuId}-${item.id}` : undefined}
                  onClick={() => {
                    close(false);
                    item.onSelect();
                  }}
                >
                  <span className="manage-label">{item.label}</span>
                  {item.note && (
                    <span className="manage-note" id={`${menuId}-${item.id}`}>
                      {item.note}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
