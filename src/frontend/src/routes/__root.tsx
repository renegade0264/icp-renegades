import { Outlet, createRootRoute } from "@tanstack/react-router";
import React from "react";
import ErrorBoundary from "../components/ErrorBoundary";

export const Route = createRootRoute({
  component: RootComponent,
  errorComponent: ({ error }) => (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div
        className="text-center p-8 rounded-xl max-w-md border"
        style={{
          background: "oklch(0.10 0.01 280 / 0.95)",
          borderColor: "oklch(0.68 0.28 200 / 0.3)",
          boxShadow: "0 0 40px oklch(0.68 0.28 200 / 0.2)",
        }}
      >
        <div className="text-6xl mb-4">⚠️</div>
        <h1 className="text-2xl font-black text-foreground mb-4">
          Route Error
        </h1>
        <p className="text-muted-foreground mb-6 text-sm font-mono">
          {error?.message || "An error occurred while loading this page."}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-6 py-2.5 rounded-lg font-bold text-sm transition-opacity hover:opacity-90"
          style={{
            background:
              "linear-gradient(135deg, oklch(0.68 0.28 200), oklch(0.62 0.26 320))",
            color: "oklch(0.98 0 0)",
          }}
        >
          Refresh Page
        </button>
      </div>
    </div>
  ),
  notFoundComponent: () => (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div
        className="text-center p-8 rounded-xl max-w-md border"
        style={{
          background: "oklch(0.10 0.01 280 / 0.95)",
          borderColor: "oklch(0.68 0.28 200 / 0.3)",
          boxShadow: "0 0 40px oklch(0.68 0.28 200 / 0.2)",
        }}
      >
        <div className="text-6xl mb-4">🔍</div>
        <h1 className="text-2xl font-black text-foreground mb-4">
          Page Not Found
        </h1>
        <p className="text-muted-foreground mb-6 text-sm">
          The page you&apos;re looking for doesn&apos;t exist.
        </p>
        <button
          type="button"
          onClick={() => {
            window.location.href = "/";
          }}
          className="px-6 py-2.5 rounded-lg font-bold text-sm transition-opacity hover:opacity-90"
          style={{
            background:
              "linear-gradient(135deg, oklch(0.68 0.28 200), oklch(0.62 0.26 320))",
            color: "oklch(0.98 0 0)",
          }}
        >
          Go to Lobby
        </button>
      </div>
    </div>
  ),
});

function RootComponent() {
  return (
    <ErrorBoundary>
      <Outlet />
    </ErrorBoundary>
  );
}
