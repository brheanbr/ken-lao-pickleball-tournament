import TopBar from './TopBar';

/**
 * The frame of the organizer-only pages (Dashboard, Members, Settings, Super
 * Settings): the top bar with the menu, the page's title, then its content,
 * or an empty card for a page that has none yet.
 */
export default function AdminPage({ title, description, status, menu, notice, children }) {
  return (
    <main className="app admin-page view-enter">
      <TopBar status={status}>{menu}</TopBar>
      <header className="admin-page-head">
        <p className="admin-page-kicker">Admin</p>
        <h1>{title}</h1>
        {description && <p className="admin-page-description">{description}</p>}
      </header>
      {notice}
      {children ?? (
        <section className="admin-empty">
          <span className="admin-empty-mark" aria-hidden="true" />
          <h2>Nothing here yet</h2>
          <p className="empty">This page is ready for what comes next.</p>
        </section>
      )}
    </main>
  );
}
