import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Home, RefreshCw } from 'lucide-react';
import { reportError } from '../lib/errorReporting';
import { LogoMark } from './Logo';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/** Catches render errors and shows a calm recovery screen instead of a blank page. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    reportError(error, {
      source: 'react',
      context: { componentStack: info.componentStack || '' },
    });
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="app-shell flex min-h-[100dvh] items-center justify-center p-5">
        <section role="alert" aria-labelledby="app-error-title" className="panel w-full max-w-md p-7 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/15">
            <LogoMark size={32} />
          </div>
          <h1 id="app-error-title" className="font-display text-[2rem] font-medium leading-tight tracking-[-0.02em] text-cream">
            Something broke on this screen
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            SceneMate saved the error so it can be fixed. Reload the page to try again. Your saved titles and nights are safe.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              <RefreshCw size={15} /> Reload SceneMate
            </button>
            <a href={import.meta.env.BASE_URL || '/'} className="btn btn-secondary">
              <Home size={15} /> Go home
            </a>
          </div>
        </section>
      </div>
    );
  }
}
