import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/audio/$clipId")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { clipResponse } = await import("@/lib/game.server");
        return clipResponse(String(params.clipId ?? ""));
      },
    },
  },
});
