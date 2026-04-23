/**
 * useQueries — backend React Query hooks for Marble Renegades.
 * Backend has no racing-specific methods yet; this is a minimal stub.
 */
import { useActor } from "@caffeineai/core-infrastructure";
import { useQuery } from "@tanstack/react-query";
import { createActor } from "../backend";

function useBackendActor() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = useActor(createActor as any);
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    actor: result.actor as Record<
      string,
      (...args: any[]) => Promise<any>
    > | null,
    isFetching: result.isFetching,
  };
}

/** Ping the backend to confirm connectivity */
export function usePing() {
  const { actor, isFetching } = useBackendActor();
  return useQuery({
    queryKey: ["ping"],
    queryFn: async () => {
      if (!actor) return null;
      return actor.ping?.() ?? "ok";
    },
    enabled: !!actor && !isFetching,
  });
}
