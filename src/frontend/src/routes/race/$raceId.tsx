import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/race/$raceId")({
  beforeLoad: () => {
    throw redirect({ to: "/" });
  },
  component: () => null,
});
