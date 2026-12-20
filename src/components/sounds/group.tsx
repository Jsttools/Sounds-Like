import { useEffect, useRef, useState } from "react";
import { Check, Copy, Users } from "lucide-react";
import { createPlaylist, gradeGuess } from "@/lib/game.functions";
import { useP2PRoom } from "@/lib/multiplayer/use-p2p-room";
import { unlockAudio } from "./audio";
import { PlayField, type RoundResult, type ScoreItem } from "./play-field";
import { useRoundAudio } from "./use-round-audio";

type Phase = "listen" | "guess" | "reveal" | "final";
type Scores = Record<string, { name: string; score: number }>;

type Running = {
  rev: number;
  hostId: string;
  playlistId: string;
  clips: { id: string }[];
  index: number;
  phase: Phase;
  reveal: { songNumber: number; title: string } | null;
  myResult: RoundResult | null;
  scores: Scores;
  submitted: string[];
};

type Snapshot = {
  kind: "snapshot";
  rev: number;
  hostId: string;
  playlistId: string;
  clips: { id: string }[];
  index: number;
  phase: Phase;
  reveal: { songNumber: number; title: string } | null;
  scores: Scores;
  submitted: string[];
};

type ResultMsg = {
  kind: "result";
  playlistId: string;
  index: number;
  correct: boolean;
  name: string;
};

const primary =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brass px-5 text-base font-semibold text-ink disabled:opacity-40";

function asSnapshot(data: unknown): Snapshot | null {
  if (!data || typeof data !== "object") return null;
  const msg = data as Snapshot;
  if (msg.kind !== "snapshot" || typeof msg.rev !== "number" || typeof msg.playlistId !== "string") return null;
  if (!Array.isArray(msg.clips) || typeof msg.index !== "number" || typeof msg.hostId !== "string") return null;
  if (msg.phase !== "listen" && msg.phase !== "guess" && msg.phase !== "reveal" && msg.phase !== "final") return null;
  return msg;
}

function asResult(data: unknown): ResultMsg | null {
  if (!data || typeof data !== "object") return null;
  const msg = data as ResultMsg;
  if (msg.kind !== "result" || typeof msg.correct !== "boolean") return null;
  if (typeof msg.index !== "number" || typeof msg.playlistId !== "string" || typeof msg.name !== "string") return null;
  return msg;
}

function toWire(running: Running): Snapshot {
  return {
    kind: "snapshot",
    rev: running.rev,
    hostId: running.hostId,
    playlistId: running.playlistId,
    clips: running.clips,
    index: running.index,
    phase: running.phase,
    reveal: running.phase === "reveal" || running.phase === "final" ? running.reveal : null,
    scores: running.scores,
    submitted: running.submitted,
  };
}

function applySnapshot(cur: Running | null, msg: Snapshot): Running {
  const same = !!cur && cur.playlistId === msg.playlistId && cur.index === msg.index;
  return {
    rev: msg.rev,
    hostId: msg.hostId,
    playlistId: msg.playlistId,
    clips: msg.clips,
    index: msg.index,
    phase: msg.phase,
    reveal: msg.reveal,
    scores: msg.scores,
    submitted: msg.submitted,
    myResult: same ? cur.myResult : null,
  };
}

async function gradeWithRetry(clipId: string, guess: number) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const graded = await gradeGuess({ data: { clipId, guess } });
    if (graded.ready) return graded;
    await new Promise((resolve) => window.setTimeout(resolve, 400));
  }
  throw new Error("not ready");
}

export function GroupRoom({
  room,
  name,
  isHost,
  rounds,
  onExit,
}: {
  room: string;
  name: string;
  isHost: boolean;
  rounds: 5 | 8 | 10;
  onExit: () => void;
}) {
  const p2p = useP2PRoom({ room, name });
  const [running, setRunning] = useState<Running | null>(null);
  const runningRef = useRef<Running | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [slow, setSlow] = useState(false);
  const [copied, setCopied] = useState(false);
  const [retry, setRetry] = useState(0);
  const revealLock = useRef(false);
  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;

  function commit(next: Running | null | ((cur: Running | null) => Running | null)) {
    setRunning((cur) => {
      const value = typeof next === "function" ? next(cur) : next;
      runningRef.current = value;
      return value;
    });
  }

  useEffect(() => {
    return p2p.onMessage((from, data) => {
      const snap = asSnapshot(data);
      if (snap && !isHostRef.current) {
        commit((cur) => {
          if (cur && snap.rev <= cur.rev) return cur;
          return applySnapshot(cur, snap);
        });
        return;
      }
      const result = asResult(data);
      if (result && isHostRef.current) {
        commit((cur) => {
          if (!cur || cur.playlistId !== result.playlistId || cur.index !== result.index) return cur;
          if (cur.submitted.includes(from) || cur.phase === "final") return cur;
          const prev = cur.scores[from]?.score ?? 0;
          return {
            ...cur,
            rev: cur.rev + 1,
            submitted: [...cur.submitted, from],
            scores: {
              ...cur.scores,
              [from]: { name: result.name || cur.scores[from]?.name || "Listener", score: prev + (result.correct ? 1 : 0) },
            },
          };
        });
      }
    });
  }, [p2p.onMessage]);

  useEffect(() => {
    if (!isHost) return;
    const cur = runningRef.current;
    if (!cur) return;
    const wire = toWire(cur);
    for (const peer of p2p.peers) {
      if (peer.connectionState === "connected") p2p.send(wire, peer.id);
    }
  }, [isHost, p2p.peers, p2p.send, running?.rev]);

  useEffect(() => {
    if (p2p.joined) return;
    const timer = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(timer);
  }, [p2p.joined]);

  const clipId = running?.clips[running.index]?.id ?? null;
  const enabled = !!running && running.phase !== "reveal" && running.phase !== "final";
  const audio = useRoundAudio(clipId, enabled, retry, () => {
    if (!isHostRef.current) return;
    commit((cur) => (cur && cur.phase === "listen" ? { ...cur, phase: "guess", rev: cur.rev + 1 } : cur));
  });

  useEffect(() => {
    if (!isHost) return;
    const cur = runningRef.current;
    if (!cur) return;
    const missing = p2p.peers.filter((peer) => !cur.scores[peer.id]);
    if (missing.length === 0) return;
    commit((now) => {
      if (!now) return now;
      let changed = false;
      const scores = { ...now.scores };
      for (const peer of missing) {
        if (!scores[peer.id]) {
          scores[peer.id] = { name: peer.name || "Listener", score: 0 };
          changed = true;
        }
      }
      return changed ? { ...now, scores, rev: now.rev + 1 } : now;
    });
  }, [isHost, p2p.peers]);

  useEffect(() => {
    if (running?.phase === "listen") revealLock.current = false;
  }, [running?.phase, running?.index]);

  useEffect(() => {
    if (!isHost || !running || running.phase !== "guess") return;
    const connected = [
      p2p.selfId,
      ...p2p.peers.filter((peer) => peer.connectionState === "connected").map((peer) => peer.id),
    ];
    const allIn = connected.every((id) => running.submitted.includes(id));
    if (allIn) {
      void finishReveal();
      return;
    }
    const timer = window.setTimeout(() => void finishReveal(), 20000);
    return () => window.clearTimeout(timer);
  }, [isHost, running?.phase, running?.index, running?.submitted.join(","), p2p.peers, p2p.selfId]);

  useEffect(() => {
    if (!isHost || !running || running.phase !== "reveal") return;
    const index = running.index;
    const timer = window.setTimeout(() => {
      commit((cur) => {
        if (!cur || cur.phase !== "reveal" || cur.index !== index) return cur;
        if (cur.index + 1 >= cur.clips.length) return { ...cur, phase: "final", rev: cur.rev + 1 };
        return {
          ...cur,
          index: cur.index + 1,
          phase: "listen",
          submitted: [],
          reveal: null,
          myResult: null,
          rev: cur.rev + 1,
        };
      });
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [isHost, running?.phase, running?.index]);

  async function finishReveal() {
    const cur = runningRef.current;
    if (!cur || cur.phase !== "guess" || revealLock.current) return;
    revealLock.current = true;
    const clip = cur.clips[cur.index];
    let reveal = cur.myResult ? { songNumber: cur.myResult.songNumber, title: cur.myResult.title } : cur.reveal;
    if (!reveal && clip) {
      try {
        const graded = await gradeWithRetry(clip.id, 0);
        reveal = { songNumber: graded.songNumber, title: graded.title };
      } catch {
        reveal = null;
      }
    }
    commit((now) => {
      if (!now || now.phase !== "guess" || now.index !== cur.index) return now;
      return { ...now, phase: "reveal", reveal, rev: now.rev + 1 };
    });
  }

  async function start() {
    setError(null);
    setStarting(true);
    try {
      const playlist = await createPlaylist({ data: { rounds } });
      const scores: Scores = { [p2p.selfId]: { name, score: 0 } };
      for (const peer of p2p.peers) scores[peer.id] = { name: peer.name || "Listener", score: 0 };
      revealLock.current = false;
      commit({
        rev: 1,
        hostId: p2p.selfId,
        playlistId: playlist.playlistId,
        clips: playlist.clips,
        index: 0,
        phase: "listen",
        reveal: null,
        myResult: null,
        scores,
        submitted: [],
      });
    } catch {
      setError("Couldn't open a playlist. Try again in a moment.");
    } finally {
      setStarting(false);
    }
  }

  async function submit(guess: number) {
    const cur = runningRef.current;
    if (!cur || busy || cur.myResult) return;
    const clip = cur.clips[cur.index];
    if (!clip) return;
    setBusy(true);
    try {
      const graded = await gradeWithRetry(clip.id, guess);
      const mine: RoundResult = {
        correct: graded.correct,
        songNumber: graded.songNumber,
        title: graded.title,
        guess,
      };
      if (isHost) {
        commit((now) => {
          if (!now || now.index !== cur.index) return now;
          const score = (now.scores[p2p.selfId]?.score ?? 0) + (graded.correct ? 1 : 0);
          const submitted = now.submitted.includes(p2p.selfId) ? now.submitted : [...now.submitted, p2p.selfId];
          return {
            ...now,
            myResult: mine,
            rev: now.rev + 1,
            submitted,
            scores: { ...now.scores, [p2p.selfId]: { name, score } },
          };
        });
      } else {
        commit((now) => (now && now.index === cur.index ? { ...now, myResult: mine } : now));
        p2p.send(
          { kind: "result", playlistId: cur.playlistId, index: cur.index, correct: graded.correct, name },
          cur.hostId,
        );
      }
    } catch {
      setError("Couldn't check that number. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const hostMissing =
    !!running && running.hostId !== p2p.selfId && p2p.joined && !p2p.peers.some((peer) => peer.id === running.hostId);

  if (!running) {
    const people = [
      { id: p2p.selfId, name, detail: "You" },
      ...p2p.peers.map((peer) => ({
        id: peer.id,
        name: peer.name || "Listener",
        detail:
          peer.connectionState === "connected" ? "In" : peer.connectionState === "failed" ? "Can't reach" : "Joining",
      })),
    ];
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col gap-6 px-5 py-8">
        <div>
          <p className="text-sm font-medium tracking-widest text-muted uppercase">Together</p>
          <h1 className="font-display text-4xl text-cream">{isHost ? "Your room is open" : "You're in the room"}</h1>
        </div>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(room).then(
              () => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              },
              () => setCopied(false),
            );
          }}
          className="flex items-center justify-between rounded-2xl border border-line bg-panel px-4 py-4"
        >
          <span className="font-display text-3xl tracking-widest text-brass">{room}</span>
          {copied ? <Check className="size-5 text-brass" /> : <Copy className="size-5 text-muted" />}
        </button>
        <p className="text-sm text-muted">
          {p2p.joined
            ? "Share the code. Everyone who joins hears the same five seconds."
            : "Opening the room…"}
        </p>
        {slow && !p2p.joined ? (
          <p className="text-sm text-cream">The room is taking a while. You can leave and play solo.</p>
        ) : null}
        <ul className="flex flex-col gap-2">
          {people.map((person) => (
            <li key={person.id} className="flex items-center justify-between rounded-2xl border border-line bg-inset px-4 py-3">
              <span className="inline-flex items-center gap-2 text-cream">
                <Users className="size-4 text-brass" />
                {person.name}
              </span>
              <span className="text-sm text-muted">{person.detail}</span>
            </li>
          ))}
        </ul>
        {people.length >= 8 ? <p className="text-sm text-muted">Best with up to 8 players.</p> : null}
        {error ? <p className="text-sm text-cream">{error}</p> : null}
        {isHost ? (
          <button
            id="btn-start"
            type="button"
            className={primary}
            disabled={!p2p.joined || starting}
            onClick={() => {
              unlockAudio();
              void start();
            }}
          >
            {starting ? "Picking songs…" : `Start ${rounds} songs`}
          </button>
        ) : (
          <p className="text-sm text-cream">Waiting for the host to start. You'll hear the same songs.</p>
        )}
        <button type="button" className="h-12 text-sm text-muted" onClick={onExit}>
          Leave
        </button>
      </div>
    );
  }

  const scores: ScoreItem[] = Object.entries(running.scores)
    .map(([id, row]) => ({ id, name: row.name, score: row.score, self: id === p2p.selfId }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const waiting = Object.entries(running.scores)
    .filter(([id]) => !running.submitted.includes(id))
    .map(([, row]) => row.name);
  const view =
    running.phase === "final"
      ? "final"
      : running.phase === "reveal"
        ? "reveal"
        : audio.needTap || audio.hearing || !audio.heard
          ? "listen"
          : running.myResult
            ? "reveal"
            : "guess";
  const revealed = running.myResult ?? (running.reveal
    ? { correct: false, songNumber: running.reveal.songNumber, title: running.reveal.title, guess: null }
    : null);
  const result =
    running.myResult ??
    (running.phase === "reveal" || running.phase === "final" ? revealed : null);

  return (
    <PlayField
      mode="group"
      roomCode={room}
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
      result={view === "reveal" || view === "final" ? result : null}
      waiting={waiting}
      hold={!!running.myResult && running.phase !== "reveal" && running.phase !== "final"}
      busy={busy}
      onSubmit={(n) => void submit(n)}
      onAgain={running.phase === "final" && isHost ? () => void start() : undefined}
      onExit={onExit}
      notice={hostMissing ? "The host dropped out. Scores stay on this screen." : null}
      error={audio.error ?? error}
    />
  );
}
