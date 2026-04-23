// useGameEngine — stub retained for import compatibility
// The active game no longer uses Cannon-es; this hook is unused but kept to avoid
// breaking any residual imports.

export interface UseGameEngineOptions {
  canvasContainer: React.RefObject<HTMLDivElement | null>;
  onStateChange: (state: unknown) => void;
}

export function useGameEngine(_options: UseGameEngineOptions) {
  return {
    registerEngine: (_engine: unknown) => {},
    startRace: () => {},
    restartRace: () => {},
    onStateChangeRef: { current: (_state: unknown) => {} },
  };
}
