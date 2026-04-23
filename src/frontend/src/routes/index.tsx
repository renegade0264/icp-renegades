import { createFileRoute } from "@tanstack/react-router";
import MarbleRaceGame from "../components/MarbleRaceGame";

export const Route = createFileRoute("/")({
  component: MarbleRaceGame,
});
