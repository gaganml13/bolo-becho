import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Icon } from './Icon';

interface Props {
  children: ReactNode;
  /** Changing this (e.g. the route) clears the error, so navigating away recovers. */
  resetKey?: string;
}

interface State {
  error: Error | null;
}

/**
 * Catches a crash in a screen and shows a calm, bilingual recovery card instead of a blank page.
 * Data on the phone (offline outbox, seller profile) is untouched.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ui] screen crashed', error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="flex-1 flex flex-col items-center justify-center px-margin py-space-xl text-center gap-space-sm bg-surface" role="alert" data-testid="error-boundary">
        <div className="w-20 h-20 rounded-full bg-error-container text-on-error-container flex items-center justify-center">
          <Icon name="sentiment_dissatisfied" className="text-[44px]" />
        </div>
        <h1 className="font-headline-md text-headline-md text-on-surface">कुछ गड़बड़ हो गई</h1>
        <p className="font-body-md text-body-md text-on-surface-variant">
          Something went wrong on this screen. आपका सामान फ़ोन में सुरक्षित है • Your saved items are safe.
        </p>
        <div className="flex flex-col w-full max-w-xs gap-space-xs pt-space-sm">
          <button
            type="button"
            className="min-h-[56px] rounded-xl bg-secondary text-on-secondary font-headline-sm text-headline-sm flex items-center justify-center gap-2 active:scale-95"
            onClick={() =>
              // A screen whose code failed to download can only be retried with a reload.
              /dynamically imported module|Importing a module script failed|ChunkLoadError/i.test(this.state.error?.message ?? '')
                ? window.location.reload()
                : this.setState({ error: null })
            }
          >
            <Icon name="refresh" className="text-[24px]" /> फिर कोशिश करें
          </button>
          <a href="/" className="min-h-[48px] rounded-xl bg-surface-container-high text-on-surface font-caption text-caption font-bold flex items-center justify-center gap-2">
            <Icon name="home" className="text-[22px]" /> होम पर जाएँ • Go home
          </a>
        </div>
      </main>
    );
  }
}

/** Full-screen spinner while a screen's code loads. */
export function PageLoading() {
  return (
    <main className="flex-1 flex flex-col items-center justify-center gap-space-sm bg-surface" role="status" aria-live="polite">
      <span className="w-12 h-12 rounded-full border-4 border-primary-fixed border-t-primary animate-spin" aria-hidden="true" />
      <span className="font-caption text-caption text-on-surface-variant">लोड हो रहा है… Loading</span>
    </main>
  );
}
