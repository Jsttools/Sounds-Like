import { useEffect, useRef, useState } from "react";
import { unlockAudio } from "./audio";
import { PlayField, type RoundResult, type ScoreItem } from "./play-field";
import { createStaticPlaylist, type StaticClip } from "@/lib/static-game";

type Phase = "listen" | "guess" | "reveal" | "final";

type Running = {
  clips: StaticClip[];
  index: number;
  phase: Phase;
  score: number;
  result: RoundResult | null;
};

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
    /* ignore */
  }
}

function useStaticRoundAudio(
  clip: StaticClip | null,
  enabled: boolean,
  retry: number,
  onFinished: () => void,
) {
  const [hearing, setHearing] = useState(false);
  const [remain, setRemain] = useState(5);
  const [needTap, setNeedTap] = useState(false);
  const [heard, setHeard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onFinishedRef = useRef(onFinished);
  const currentRun = useRef<object | null>(null);
  onFinishedRef.current = onFinished;

  useEffect(() => {
    if (!clip || !enabled) {
      setHearing(false);
      return;
    }
    const run = {};
    currentRun.current = run;
    setHearing(true);
    setNeedTap(false);
    setError(null);
    setRemain(5);
    setHeard(false);

    void (async () => {
      const node = new Audio();
      node.preload = "auto";
      node.setAttribute("playsinline", "true");
      node.src = clip.url;
      try {
        await new Promise<void>((resolve, reject) => {
          const onCan = () => {
            node.removeEventListener("canplay", onCan);
            resolve();
          };
          const onErr = () => {
            node.removeEventListener("error", onErr);
            reject(new Error("load"));
          };
          node.addEventListener("canplay", onCan);
          node.addEventListener("error", onErr);
          setTimeout(() => reject(new Error("timeout")), 12000);
        });
      } catch {
        if (currentRun.current === run) setError("That recording didn't load. Try again.");
        setHearing(false);
        return;
      }
      if (currentRun.current !== run) return;
      try {
        node.currentTime = clip.startSec;
        await node.play();
      } catch (err) {
        if (err instanceof DOMException && err.name === "NotAllowedError") {
          setNeedTap(true);
          setHearing(false);
          return;
        }
        setError("Couldn't play that clip.");
        setHearing(false);
        return;
      }
      if (currentRun.current !== run) {
        node.pause();
        return;
      }
      const started = performance.now();
      await new Promise<void>((resolve) => {
        const step = () => {
          if (currentRun.current !== run) return resolve();
          const left = Math.max(0, 5 - (performance.now() - started) / 1000);
          setRemain(left);
          if (left <= 0) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      node.pause();
      if (currentRun.current === run) {
        setHearing(false);
        setHeard(true);
        onFinishedRef.current();
      }
    })();

    return () => {
      currentRun.current = null;
    };
  }, [clip, enabled, retry]);

  return { hearing, remain, needTap, heard, error };
}

export function StaticSoloGame({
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
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const clips = createStaticPlaylist(rounds);
    setRunning({ clips, index: 0, phase: "listen", score: 0, result: null });
  }, [rounds]);

  const clip = running?.clips[running.index] ?? null;
  const enabled = !!running && running.phase !== "reveal" && running.phase !== "final";
  const audio = useStaticRoundAudio(clip, enabled, retry, () => {
    setRunning((cur) => (cur && cur.phase === "listen" ? { ...cur, phase: "guess" } : cur));
  });

  useEffect(() => {
    if (running?.phase === "final") rememberBest(running.score, running.clips.length);
  }, [running?.phase, running?.score, running?.clips.length]);

  function submit(guess: number) {
    if (!running || running.result) return;
    const c = running.clips[running.index];
    if (!c) return;
    const correct = guess === c.songNumber;
    setRunning((cur) => {
      if (!cur) return cur;
      return {
        ...cur,
        phase: "reveal",
        score: cur.score + (correct ? 1 : 0),
        result: {
          correct,
          songNumber: c.songNumber,
          title: c.title,
          guess,
        },
      };
    });
  }

  function next() {
    setRunning((cur) => {
      if (!cur) return cur;
      if (cur.index + 1 >= cur.clips.length) return { ...cur, phase: "final" };
      return { ...cur, index: cur.index + 1, phase: "listen", result: null };
    });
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
      busy={false}
      onSubmit={submit}
      onNext={next}
      nextLabel={last ? "See score" : "Next song"}
      onAgain={onAgain}
      onExit={onExit}
      notice={null}
      error={audio.error}
    />
  );
}
