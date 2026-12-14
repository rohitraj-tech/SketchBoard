import { Component, lazy, Suspense, type ReactNode } from 'react';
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
  return (
    <WorkspaceBoundary>
      <Suspense
        fallback={
          <main className="fallback" role="status">
            Opening workspace…
          </main>
        }
      >
        <Workspace />
      </Suspense>
    </WorkspaceBoundary>
  );
}
