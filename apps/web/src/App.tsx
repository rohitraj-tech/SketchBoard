import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { Dashboard } from './dashboard/Dashboard';
const Workspace = lazy(() => import('./Workspace'));

/** Keep a failed workspace chunk or render error recoverable with a fresh page load. */
class WorkspaceBoundary extends Component<{ children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error) {
    console.error('Workspace could not open.', error);
  }
  override render() {
    return this.state.failed ? (
      <main className="fallback" role="alert">
        <h1>Workspace could not open</h1>
        <button onClick={() => location.reload()}>Reload workspace</button>
      </main>
    ) : (
      this.props.children
    );
  }
}

/** Display an accessible loading status while the board interface is being fetched. */
export function App() {
  const [dashboard, setDashboard] = useState(false);
  return (
    <WorkspaceBoundary>
      <Suspense
        fallback={
          <main className="fallback" role="status">
            Opening workspace…
          </main>
        }
      >
        {dashboard ? (
          <Dashboard onClose={() => setDashboard(false)} />
        ) : (
          <>
            <button className="open-dashboard" onClick={() => setDashboard(true)}>
              Boards
            </button>
            <Workspace />
          </>
        )}
      </Suspense>
    </WorkspaceBoundary>
  );
}
