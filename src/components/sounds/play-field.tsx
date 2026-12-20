import { useState } from "react";
import { Check, Copy, RotateCcw, X } from "lucide-react";

export type ScoreItem = { id: string; name: string; score: number; self?: boolean };
export type RoundResult = {
  correct: boolean;
  songNumber: number;
  title: string;
  guess: number | null;
};

const primary =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brass px-5 text-base font-semibold text-ink disabled:opacity-40";
const ghost =
  "inline-flex h-12 items-center justify-center rounded-full px-4 text-sm font-medium text-muted";

function names(list: string[]) {
  if (list.length === 0) return "";
  if (list.length === 1) return list[0]!;
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(", ")}, and ${list[list.length - 1]}`;
}

export function PlayField({
  mode,
  roomCode,
  index,
  total,
  view,
  remain,
  needTap,
  onTap,
  scores,
  result,
  waiting,
  hold,
  busy,
  onSubmit,
  onNext,
  nextLabel,
  onAgain,
  onExit,
  notice,
  error,
}: {
  mode: "solo" | "group";
  roomCode?: string;
  index: number;
  total: number;
  view: "listen" | "guess" | "reveal" | "final";
  remain: number;
  needTap: boolean;
  onTap: () => void;
  scores: ScoreItem[];
  result: RoundResult | null;
  waiting: string[];
  hold: boolean;
  busy: boolean;
  onSubmit: (n: number) => void;
  onNext?: () => void;
  nextLabel?: string;
  onAgain?: () => void;
  onExit: () => void;
  notice?: string | null;
  error?: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const count = Math.max(0, Math.ceil(remain - 0.05));
  const top = scores.reduce((max, row) => Math.max(max, row.score), 0);
  const spinning = view === "listen" && !needTap && !error;

  async function copyCode() {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col gap-6 px-5 py-6" data-phase={view}>
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium tracking-widest text-muted uppercase">
            {mode === "group" ? "Room" : "Solo"}
          </p>
          <h1 className="font-display text-3xl text-cream">Sounds Like</h1>
        </div>
        {roomCode ? (
          <button type="button" onClick={() => void copyCode()} className="rounded-full border border-line bg-panel px-3 py-2 text-sm text-cream">
            <span className="font-display tracking-widest">{roomCode}</span>
            {copied ? <Check className="ml-2 inline size-4 text-brass" /> : <Copy className="ml-2 inline size-4 text-muted" />}
          </button>
        ) : null}
      </header>

      {view !== "final" ? (
        <div className="flex gap-1.5" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= index ? "bg-brass" : "bg-line"}`} />
          ))}
        </div>
      ) : null}

      {notice ? <p className="rounded-2xl border border-line bg-panel px-4 py-3 text-sm text-cream">{notice}</p> : null}

      {view === "final" ? (
        <section className="flex flex-1 flex-col gap-5">
          <div>
            <p className="text-sm text-muted">Final scores</p>
            <h2 className="font-display text-4xl text-cream">{top === 0 ? "No one landed one" : "That's the set"}</h2>
          </div>
          <ol className="flex flex-col gap-2">
            {scores.map((row) => (
              <li
                key={row.id}
                className={`flex items-center justify-between rounded-2xl border px-4 py-3 ${
                  row.score === top && top > 0 ? "border-brass bg-panel" : "border-line bg-inset"
                }`}
              >
                <span className="text-base text-cream">
                  {row.name}
                  {row.self ? <span className="text-muted"> · you</span> : null}
                </span>
                <span className="font-display text-2xl text-brass">{row.score}</span>
              </li>
            ))}
          </ol>
          {onAgain ? (
            <button id="btn-again" type="button" className={primary} onClick={onAgain}>
              <RotateCcw className="size-4" />
              Play again
            </button>
          ) : (
            <p className="text-center text-sm text-muted">The host can start another set.</p>
          )}
        </section>
      ) : (
        <section className="flex flex-1 flex-col items-center gap-5">
          <p className="text-sm text-muted">
            Song {index + 1} of {total}
          </p>
          <div className={spinning ? "disc spin" : "disc"} aria-hidden="true">
            <span className="disc-mark">SL</span>
          </div>

          {view === "listen" ? (
            <div className="flex w-full flex-col items-center gap-4">
              {error ? <p className="text-center text-sm text-cream">{error}</p> : null}
              {needTap || error ? (
                <button id="btn-hear" type="button" className={primary} onClick={onTap}>
                  {error ? "Try the clip again" : "Tap to hear"}
                </button>
              ) : (
                <>
                  <div className="eq" aria-hidden="true">
                    {Array.from({ length: 12 }, (_, i) => (
                      <span key={i} />
                    ))}
                  </div>
                  <p className="font-display text-6xl text-brass" aria-live="polite">
                    {count || 1}
                  </p>
                  <p className="text-center text-base text-muted">Listen. The number box comes after.</p>
                </>
              )}
            </div>
          ) : null}

          {view === "guess" ? <GuessBox busy={busy} onSubmit={onSubmit} /> : null}

          {view === "reveal" && result ? (
            <div className="flex w-full flex-col items-center gap-3 text-center" aria-live="polite">
              {result.correct ? <Check className="size-8 text-brass" /> : <X className="size-8 text-muted" />}
              <h2 className="font-display text-4xl text-cream">
                {result.guess == null ? "Time's up" : result.correct ? "That's the one" : "Not this one"}
              </h2>
              {result.guess != null && !result.correct ? <p className="text-sm text-muted">You said {result.guess}</p> : null}
              <p className="text-lg text-cream">
                <span className="text-brass">{result.songNumber}.</span> {result.title}
              </p>
              <a
                className="text-sm text-muted underline decoration-line underline-offset-4"
                href="https://www.jw.org/en/library/music-songs/sing-out-joyfully/"
                target="_blank"
                rel="noreferrer"
              >
                Sing Out Joyfully on JW.ORG
              </a>
              {hold && waiting.length > 0 ? <p className="text-sm text-muted">Waiting for {names(waiting)}</p> : null}
              {hold && waiting.length === 0 ? <p className="text-sm text-muted">Everyone's in.</p> : null}
              {onNext ? (
                <button id="btn-next" type="button" className={primary} onClick={onNext}>
                  {nextLabel ?? "Next song"}
                </button>
              ) : hold ? null : (
                <p className="text-sm text-muted">Next song in a moment.</p>
              )}
            </div>
          ) : null}
        </section>
      )}

      {view !== "final" && scores.length > 1 ? (
        <ul className="flex flex-wrap gap-2">
          {scores.map((row) => (
            <li key={row.id} className="rounded-full border border-line bg-panel px-3 py-1 text-sm text-cream">
              {row.name} <span className="text-brass">{row.score}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {view !== "final" && scores.length === 1 ? (
        <p className="text-center text-sm text-muted">
          Correct so far <span className="text-brass">{scores[0]?.score ?? 0}</span>
        </p>
      ) : null}

      <button type="button" className={ghost} onClick={onExit}>
        Leave
      </button>
    </div>
  );
}

function GuessBox({ busy, onSubmit }: { busy: boolean; onSubmit: (n: number) => void }) {
  const [value, setValue] = useState("");
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= 164;
  return (
    <form
      className="flex w-full flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && !busy) onSubmit(n);
      }}
    >
      <label htmlFor="song-number" className="text-center font-display text-3xl text-cream">
        Which number was that?
      </label>
      <input
        id="song-number"
        inputMode="numeric"
        autoComplete="off"
        maxLength={3}
        value={value}
        onChange={(event) => setValue(event.target.value.replace(/\D/g, "").slice(0, 3))}
        placeholder="1–164"
        className="h-16 w-full rounded-2xl border border-line bg-inset text-center font-display text-4xl text-cream outline-none"
      />
      <p className="text-center text-sm text-muted">Songs in the book run from 1 to 164.</p>
      <button id="btn-guess" type="submit" className={primary} disabled={!valid || busy}>
        {busy ? "Checking…" : "Lock it in"}
      </button>
    </form>
  );
}
