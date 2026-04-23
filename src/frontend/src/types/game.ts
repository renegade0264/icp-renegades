// game.ts — type stubs retained for import compatibility
// The active game (MarbleRaceGame.tsx) is self-contained and does not use these.

export type GamePhase = "idle" | "countdown" | "racing" | "finished";

export interface MarbleData {
  id: string;
  name: string;
  color: string;
  position: [number, number, number];
  velocity: [number, number, number];
  isPlayer: boolean;
}

export interface RaceState {
  phase: GamePhase;
  elapsedSeconds: number;
  countdownValue: number | null;
  playerPosition: number;
  totalMarbles: number;
  marbles: MarbleData[];
  finishOrder: string[];
}

export interface RaceResult {
  position: number;
  timeSeconds: number;
  finishOrder: Array<{ id: string; name: string; timeSeconds: number }>;
}

export interface GameEngineRef {
  startRace: () => void;
  restartRace: () => void;
  dispose: () => void;
}
