import * as React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertCircle } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** What to show instead. A function gets a retry to put on a button. */
  fallback?: React.ReactNode | ((retry: () => void) => React.ReactNode);
  onReset?: () => void;
  onError?: (error: Error) => void;
  /** A new value clears the error, so moving to another page recovers without a click. */
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
    this.props.onError?.(error);
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.hasError && previous.resetKey !== this.props.resetKey) this.handleReset();
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      const { fallback } = this.props;
      if (fallback) return typeof fallback === 'function' ? fallback(this.handleReset) : fallback;

      return (
        <Card className="p-6 m-4 border-destructive/50 bg-destructive/5">
          <div className="flex items-start gap-4">
            <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
            <div className="flex-1 space-y-3">
              <h3 className="font-semibold text-foreground">Something went wrong</h3>
              <p className="text-sm text-muted-foreground">
                An error occurred while loading this feature. Please try again.
              </p>
              {this.state.error && (
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer hover:text-foreground">
                    Error details
                  </summary>
                  <pre className="mt-2 p-2 bg-muted rounded text-xs overflow-auto">
                    {this.state.error.message}
                  </pre>
                </details>
              )}
              <Button onClick={this.handleReset} size="sm" variant="outline">
                Close
              </Button>
            </div>
          </div>
        </Card>
      );
    }

    return this.props.children;
  }
}
