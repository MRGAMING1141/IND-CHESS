import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('IND Chess ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      let displayMsg = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; path?: string };
        if (parsed.error) {
          displayMsg = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
        }
      } catch {
        // Not a JSON FirestoreErrorInfo payload
      }

      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F5F5F3] dark:bg-[#07101F] text-[#151E19] dark:text-[#F1F4EE]">
          <div className="max-w-md w-full rounded-xl border border-[#D8DFD5] dark:border-[#2A3730] bg-white dark:bg-[#17191F] p-6">
            <div className="flex items-center gap-3 text-amber-600 dark:text-amber-400 mb-3">
              <AlertTriangle size={22} />
              <h1 className="text-lg font-semibold">Something went wrong</h1>
            </div>
            <p className="text-sm text-[#52555E] dark:text-[#9CA3AF] mb-5 leading-relaxed">
              {displayMsg}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1D4ED8] dark:bg-[#38BDF8] text-white dark:text-[#07101F] text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              <RotateCcw size={16} />
              Reload IND Chess
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
