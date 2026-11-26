import { Component, type ReactNode } from 'react';

/** If a screen breaks, the person sees what to do instead of an empty page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="auth">
        <div className="auth__card" role="alert">
          <h1>Algo deu errado nesta tela</h1>
          <p className="muted">Nada foi alterado por causa desta falha. Recarregue a página para continuar.</p>
          <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>Recarregar</button>
        </div>
      </main>
    );
  }
}
