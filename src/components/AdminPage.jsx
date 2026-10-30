import TopBar from './TopBar';

/**
 * The organizer-only pages (Dashboard, Members, Settings). Each is a
 * placeholder for now: the top bar with the menu, the page's title, and an
 * empty card ready for content.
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
