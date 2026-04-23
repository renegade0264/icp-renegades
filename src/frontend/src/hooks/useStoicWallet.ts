/**
 * useStoicWallet — stub (Stoic wallet not used in this pure racing game).
 */
export function useStoicWallet() {
  return {
    isConnected: false as const,
    principal: null as string | null,
    accountId: null as string | null,
    connect: async () => {},
    disconnect: () => {},
  };
}
