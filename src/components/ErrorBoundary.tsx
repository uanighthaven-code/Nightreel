import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error.' };
  }

  componentDidCatch(error: Error) {
    console.error('NightReel boundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0F1A] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#111827] border border-[#1F2D45] rounded-2xl p-6 space-y-4">
            <h1 className="text-xl font-semibold text-white">Something interrupted NightReel</h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Your locally saved profiles and watchlists are safe. Reload to continue browsing.
            </p>
            <p className="text-xs font-mono text-rose-300 break-words bg-[#0A0F1A] p-3 rounded-lg border border-[#1F2D45]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300"
            >
              Reload NightReel
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
