import { useEffect, useState } from "react";
import { createPlaylist, gradeGuess } from "@/lib/game.functions";
import { unlockAudio } from "./audio";
import { PlayField, type RoundResult, type ScoreItem } from "./play-field";
import { useRoundAudio } from "./use-round-audio";

type Phase = "listen" | "guess" | "reveal" | "final";

type Running = {
  clips: { id: string }[];
  index: number;
  phase: Phase;
  score: number;
  result: RoundResult | null;
};

async function gradeWithRetry(clipId: string, guess: number) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const graded = await gradeGuess({ data: { clipId, guess } });
    if (graded.ready) return graded;
    await new Promise((resolve) => window.setTimeout(resolve, 400));
  }
  throw new Error("The answer isn't ready yet. Try once more.");
}

function rememberBest(correct: number, total: number) {
  try {
    const raw = localStorage.getItem("sounds-like-best");
    const prev = raw ? (JSON.parse(raw) as { correct: number; total: number }) : null;
    const better =
      !prev ||
      correct / total > prev.correct / prev.total ||
      (correct === prev.correct && total < prev.total);
    if (better) localStorage.setItem("sounds-like-best", JSON.stringify({ correct, total }));
  } catch {
    /* ignore a bad save */
  }
}

export function SoloGame({
  name,
  rounds,
  onExit,
  onAgain,
}: {
  name: string;
  rounds: 5 | 8 | 10;
  onExit: () => void;
  onAgain: () => void;
}) {
  const [running, setRunning] = useState<Running | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancel = false;
    void (async () => {
      try {
        const playlist = await createPlaylist({ data: { rounds } });
        if (cancel) return;
        setRunning({ clips: playlist.clips, index: 0, phase: "listen", score: 0, result: null });
      } catch {
        if (!cancel) setLoadError("Couldn't open a playlist. Try again in a moment.");
      }
    })();
    return () => {
      cancel = true;
    };
  }, [rounds]);

  const clipId = running?.clips[running.index]?.id ?? null;
  const enabled = !!running && running.phase !== "reveal" && running.phase !== "final";
  const audio = useRoundAudio(clipId, enabled, retry, () => {
    setRunning((cur) => (cur && cur.phase === "listen" ? { ...cur, phase: "guess" } : cur));
  });

  useEffect(() => {
    if (running?.phase === "final") rememberBest(running.score, running.clips.length);
  }, [running?.phase, running?.score, running?.clips.length]);

  async function submit(guess: number) {
    if (!running || busy || running.result) return;
    const clip = running.clips[running.index];
    if (!clip) return;
    setBusy(true);
    try {
      const graded = await gradeWithRetry(clip.id, guess);
      setRunning((cur) => {
        if (!cur) return cur;
        return {
          ...cur,
          phase: "reveal",
          score: cur.score + (graded.correct ? 1 : 0),
          result: {
            correct: graded.correct,
            songNumber: graded.songNumber,
            title: graded.title,
            guess,
          },
        };
      });
    } catch {
      setLoadError("Couldn't check that number. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function next() {
    setRunning((cur) => {
      if (!cur) return cur;
      if (cur.index + 1 >= cur.clips.length) return { ...cur, phase: "final" };
      return { ...cur, index: cur.index + 1, phase: "listen", result: null };
    });
  }

  if (loadError && !running) {
    return (
      <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-5">
        <p className="text-base text-cream">{loadError}</p>
        <button type="button" className="h-12 rounded-full bg-brass text-base font-semibold text-ink" onClick={onExit}>
          Back
        </button>
      </div>
    );
  }

  if (!running) {
    return (
      <div className="flex min-h-screen items-center justify-center px-5">
        <p className="text-base text-muted">Picking songs…</p>
      </div>
    );
  }

  const scores: ScoreItem[] = [{ id: "solo", name, score: running.score, self: true }];
  const last = running.index + 1 >= running.clips.length;
  const view =
    running.phase === "final"
      ? "final"
      : running.phase === "reveal"
        ? "reveal"
        : audio.needTap || audio.hearing || !audio.heard
          ? "listen"
          : "guess";

  return (
    <PlayField
      mode="solo"
      index={running.index}
      total={running.clips.length}
      view={view}
      remain={audio.remain}
      needTap={audio.needTap}
      onTap={() => {
        unlockAudio();
        setRetry((n) => n + 1);
      }}
      scores={scores}
      result={running.result}
      waiting={[]}
      hold={false}
      busy={busy}
      onSubmit={(n) => void submit(n)}
      onNext={running.phase === "reveal" ? next : undefined}
      nextLabel={last ? "See score" : "Next song"}
      onAgain={running.phase === "final" ? onAgain : undefined}
      onExit={onExit}
      error={audio.error ?? loadError}
    />
  );
}
