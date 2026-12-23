import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { logAppError } from '../services/errorLogger';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('VeloPal ErrorBoundary caught:', error, info);
    void logAppError({
      source: 'boundary',
      message: error.message || 'React ErrorBoundary caught an error',
      route: typeof window !== 'undefined' ? window.location.pathname : '/',
      severity: 'error',
    });
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      let friendly = 'Something went wrong while loading this view.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && parsed.operationType && parsed.error) {
          friendly = `Database ${parsed.operationType} on ${parsed.path ?? 'resource'} failed: ${parsed.error}`;
        }
      } catch {
        friendly = this.state.message;
      }

      return (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="glass-panel-strong rounded-[26px] max-w-md w-full p-7 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Unable to load VeloPal
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed break-words">
              {friendly}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="glass-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-[#6344f5] dark:bg-[#8b74ff] text-white font-semibold text-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
