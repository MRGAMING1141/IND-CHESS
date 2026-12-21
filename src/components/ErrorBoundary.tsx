import React from 'react';
import { AlertTriangle, RotateCcw, RefreshCw } from 'lucide-react';

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  variant?: 'fullscreen' | 'route';
  resetKey?: string | number;
  label?: string;
  onRetry?: () => void;
}

interface State {
  hasError: boolean;
  message: string;
  isChunkError: boolean;
}

function extractErrorMessage(error: unknown): { message: string; isChunkError: boolean } {
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'An unexpected error occurred.';

  const isChunkError =
    /Failed to fetch dynamically imported module|ChunkLoadError|Loading chunk|Importing a module script failed/i.test(
      rawMessage,
    );

  if (isChunkError) {
    return {
      message: 'A newer version or slow connection prevented this page from loading. Please try again.',
      isChunkError: true,
    };
  }

  try {
    const parsed = JSON.parse(rawMessage) as { error?: string; operationType?: string };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim().length > 0) {
      // Never expose internal Firestore collection/document paths to the UI.
      const clean = parsed.error.replace(/\bprojects\/[^\s)]+/gi, '').trim();
      return {
        message: clean || 'Unable to complete this request right now. Please try again.',
        isChunkError: false,
      };
    }
  } catch {
    // Plain error message
  }

  return {
    message: rawMessage || 'An unexpected error occurred.',
    isChunkError: false,
  };
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, State> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '', isChunkError: false };
  }

  static getDerivedStateFromError(error: unknown): State {
    const { message, isChunkError } = extractErrorMessage(error);
    return {
      hasError: true,
      message,
      isChunkError,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error(
      `IND Chess ErrorBoundary${this.props.label ? ` [${this.props.label}]` : ''}:`,
      error,
      info.componentStack,
    );
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && this.props.resetKey !== prevProps.resetKey) {
      this.setState({ hasError: false, message: '', isChunkError: false });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '', isChunkError: false });
    this.props.onRetry?.();
  };

  private handleReload = () => {
    this.setState({ hasError: false, message: '', isChunkError: false });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const isRoute = this.props.variant === 'route';
      const heading = this.state.isChunkError
        ? 'Could not load this view'
        : this.props.label
          ? `${this.props.label} ran into a snag`
          : 'Something went wrong';

      return (
        <div
          role="alert"
          data-testid={isRoute ? 'route-error-boundary' : 'app-error-boundary'}
          className={
            isRoute
              ? 'min-h-[48vh] flex items-center justify-center p-4 sm:p-6'
              : 'min-h-screen flex items-center justify-center p-6 bg-[#F6F1E6] dark:bg-[#071510] text-[#16201B] dark:text-[#F5EFE2]'
          }
        >
          <div className="ind-glass-card max-w-md w-full rounded-2xl border border-[#C9971F]/35 dark:border-[#E4B43B]/28 p-6 sm:p-7 space-y-5 shadow-[0_18px_48px_-18px_rgba(4,16,12,0.55)]">
            <div className="flex items-start gap-3.5">
              <div className="h-10 w-10 rounded-xl border border-[#C9971F]/35 dark:border-[#E4B43B]/35 bg-[#E4B43B]/14 flex items-center justify-center shrink-0">
                <AlertTriangle size={20} className="text-[#9E7412] dark:text-[#F2CF6C]" />
              </div>
              <div className="min-w-0 space-y-1">
                <h1 className="font-display text-xl font-bold text-[#16201B] dark:text-[#FAF5E8] leading-snug">
                  {heading}
                </h1>
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#8F6A00] dark:text-[#E4B43B]/90">
                  {isRoute ? 'View Isolated' : 'IND Chess Recovery'}
                </p>
              </div>
            </div>

            <p className="text-sm text-[#49534E] dark:text-[#B7C7BF] leading-relaxed break-words">
              {this.state.message}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                data-testid="error-boundary-retry"
                onClick={this.handleRetry}
                className="ind-cta-brass inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
              >
                <RefreshCw size={15} />
                Try again
              </button>
              <button
                type="button"
                data-testid="error-boundary-reload"
                onClick={this.handleReload}
                className="ind-btn-glass inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
              >
                <RotateCcw size={15} />
                Reload app
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
