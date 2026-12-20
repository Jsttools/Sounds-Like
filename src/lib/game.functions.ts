import { createServerFn } from "@tanstack/react-start";

function roundsOf(input: unknown) {
  const rounds =
    typeof input === "object" && input !== null && "rounds" in input ? Number((input as { rounds: unknown }).rounds) : NaN;
  if (rounds !== 5 && rounds !== 8 && rounds !== 10) throw new Error("Choose 5, 8, or 10 songs.");
  return rounds;
}

function clipIdOf(input: unknown) {
  const clipId =
    typeof input === "object" && input !== null && "clipId" in input ? String((input as { clipId: unknown }).clipId) : "";
  if (!/^[a-z0-9]{8,24}$/.test(clipId)) throw new Error("Unknown clip.");
  return clipId;
}

export const createPlaylist = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ rounds: roundsOf(input) }))
  .handler(async ({ data }) => {
    const { makePlaylist } = await import("./game.server");
    return makePlaylist(data.rounds);
  });

export const beginClip = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ clipId: clipIdOf(input) }))
  .handler(async ({ data }) => {
    const { beginClip: open } = await import("./game.server");
    return open(data.clipId);
  });

export const gradeGuess = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const clipId = clipIdOf(input);
    const guess =
      typeof input === "object" && input !== null && "guess" in input ? Number((input as { guess: unknown }).guess) : NaN;
    if (!Number.isInteger(guess) || guess < 0 || guess > 164) throw new Error("Enter a song number from 1 to 164.");
    return { clipId, guess };
  })
  .handler(async ({ data }) => {
    const { gradeGuess: grade } = await import("./game.server");
    return grade(data.clipId, data.guess);
  });
