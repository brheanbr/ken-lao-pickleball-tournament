import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CLUB } from '../club';

const icon = (paths) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {paths}
  </svg>
);

/** The organizer's pages, in menu order. */
export const ADMIN_PAGES = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: icon(
      <>
        <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
      </>
    ),
  },
  {
    id: 'members',
    label: 'Members',
    icon: icon(
      <>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
        <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6" />
      </>
    ),
  },
  {
    id: 'open-plays',
    label: 'Open Plays',
    icon: icon(
      <>
        <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
        <path d="M3.5 10h17M8 3v4M16 3v4" />
      </>
    ),
  },
  {
    id: 'super-settings',
    label: 'Super Settings',
    icon: icon(
      <>
        <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6L12 3z" />
        <path d="M9 12l2 2 4-4" />
      </>
    ),
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: icon(
      <>
        <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
        <circle cx="16" cy="7" r="2.2" />
        <circle cx="8" cy="17" r="2.2" />
      </>
    ),
  },
];

const LOGOUT_ICON = icon(<path d="M14 4h3.5A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5H14M10 16l-4-4 4-4M6 12h10" />);

/**
 * The organizer's hamburger menu: a slide-in drawer with their pages and
 * Log out. The drawer is rendered at the end of the page so a blurred
 * parent bar can't clip it. A sub-organizer gets no pages, only Log out
 * (`isSubOrganizer`).
 */
export default function AdminMenu({ current, onNavigate, onLogout, isSubOrganizer = false }) {
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef(null);
  const drawerRef = useRef(null);
  const drawerId = useId();

  const close = () => {
    setIsOpen(false);
    buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    drawerRef.current?.querySelector('[aria-current="page"], button')?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (action) => {
    setIsOpen(false);
    action();
  };

  return (
    <>
      <button
        ref={buttonRef}
        className={`menu-button${isOpen ? ' is-open' : ''}`}
        aria-label="Menu"
        aria-expanded={isOpen}
        aria-controls={drawerId}
        onClick={() => (isOpen ? close() : setIsOpen(true))}
      >
        <span aria-hidden="true" />
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </button>

      {isOpen &&
        createPortal(
          <div className="menu-layer">
            <div className="menu-backdrop" onClick={close} />
            <nav id={drawerId} ref={drawerRef} className="menu-drawer" aria-label="Admin menu">
              <div className="menu-drawer-head">
                <span className="menu-drawer-brand">
                  <img src={CLUB.logo} alt="" />
                  <span>
                    <strong>{CLUB.name}</strong>
                    <span className="menu-drawer-role">{isSubOrganizer ? 'Sub-organizer' : 'Admin'}</span>
                  </span>
                </span>
                <button className="menu-close" aria-label="Close menu" onClick={close}>
                  ✕
                </button>
              </div>

              <ul className="menu-items">
                {(isSubOrganizer ? [] : ADMIN_PAGES).map((page) => (
                  <li key={page.id}>
                    <button
                      className="menu-item"
                      aria-current={page.id === current ? 'page' : undefined}
                      onClick={() => choose(() => onNavigate(page.id))}
                    >
                      {page.icon}
                      {page.label}
                    </button>
                  </li>
                ))}
              </ul>

              <button className="menu-item menu-logout" onClick={() => choose(onLogout)}>
                {LOGOUT_ICON}
                Log out
              </button>
            </nav>
          </div>,
          document.body
        )}
    </>
  );
}
