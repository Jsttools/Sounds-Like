import { useEffect, useRef, useState } from "react";
import { beginClip } from "@/lib/game.functions";
import { playFive, stopAudio } from "./audio";

export function useRoundAudio(clipId: string | null, enabled: boolean, retry: number, onFinished: () => void) {
  const [hearing, setHearing] = useState(false);
  const [remain, setRemain] = useState(5);
  const [needTap, setNeedTap] = useState(false);
  const [heard, setHeard] = useState(false);
  const [tracked, setTracked] = useState(clipId);
  const [error, setError] = useState<string | null>(null);
  const onFinishedRef = useRef(onFinished);
  const currentRun = useRef<object | null>(null);
  onFinishedRef.current = onFinished;

  if (clipId !== tracked) {
    setTracked(clipId);
    setHeard(false);
  }

  useEffect(() => {
    if (!clipId || !enabled) {
      setHearing(false);
      return;
    }
    const run = {};
    currentRun.current = run;
    setHearing(true);
    setNeedTap(false);
    setError(null);
    setRemain(5);
    void (async () => {
      const status = await playFive(clipId, {
        onStarted: () => {
          if (currentRun.current !== run) return;
          void beginClip({ data: { clipId } }).catch(() => {});
        },
        onProgress: (left) => {
          if (currentRun.current === run) setRemain(left);
        },
      });
      if (currentRun.current !== run) return;
      setHearing(false);
      if (status === "blocked") {
        setNeedTap(true);
        return;
      }
      if (status === "error") {
        setError("That recording didn't load. Try again.");
        return;
      }
      if (status === "ok") {
        setHeard(true);
        onFinishedRef.current();
      }
    })();
    return () => {
      if (currentRun.current === run) currentRun.current = null;
      stopAudio();
    };
  }, [clipId, enabled, retry]);

  return { hearing, remain, needTap, heard, error };
}
