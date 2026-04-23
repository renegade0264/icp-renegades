import React, { type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ErrorBoundary caught:", error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: undefined });
    window.location.href = "/";
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div
          className="min-h-screen flex items-center justify-center bg-background"
          style={{ fontFamily: "var(--font-display), sans-serif" }}
        >
          <div
            className="text-center p-8 rounded-xl max-w-md border"
            style={{
              background: "oklch(0.10 0.01 280 / 0.95)",
              borderColor: "oklch(0.65 0.32 30 / 0.5)",
              boxShadow: "0 0 40px oklch(0.65 0.32 30 / 0.3)",
            }}
          >
            <div className="text-5xl mb-4">⚠️</div>
            <h1
              className="text-2xl font-black mb-3"
              style={{ color: "oklch(0.70 0.30 40)" }}
            >
              Something went wrong
            </h1>
            <p className="text-muted-foreground text-sm mb-2 font-mono">
              {this.state.error?.message ?? "An unexpected error occurred."}
            </p>
            <p className="text-muted-foreground text-xs mb-6">
              This might be due to a network issue, wallet connection problem,
              or a temporary service disruption.
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="px-6 py-2.5 rounded-lg font-bold text-sm transition-opacity hover:opacity-90"
              style={{
                background:
                  "linear-gradient(135deg, oklch(0.68 0.28 200), oklch(0.62 0.26 320))",
                color: "oklch(0.98 0 0)",
              }}
              data-ocid="btn-error-reset"
            >
              Return to Lobby
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
