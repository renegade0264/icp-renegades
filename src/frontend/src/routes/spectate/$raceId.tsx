import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/spectate/$raceId")({
  beforeLoad: () => {
    throw redirect({ to: "/" });
  },
  component: () => null,
});
