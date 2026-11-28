import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: React.ReactNode;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Unexpected multiplayer or cloud error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Arena ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="max-w-lg mx-auto my-12 p-6 rounded-2xl border border-rose-500/40 bg-white dark:bg-[#0E1729] text-slate-900 dark:text-slate-100 space-y-4"
        >
          <div className="flex items-center gap-3 text-rose-500">
            <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <h2 className="font-display font-bold text-base">Gateway Arena Recovery</h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 break-words">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              this.props.onReset?.();
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Reload Arena
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
