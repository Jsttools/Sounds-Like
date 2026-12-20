import { useEffect, useState } from "react";
import { Headphones, Users } from "lucide-react";
import { unlockAudio } from "./audio";
import { GroupRoom } from "./group";
import { SoloGame } from "./solo";

const ROOM = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(7));
  let out = "";
  for (const b of bytes) out += ROOM[b % ROOM.length];
  return out;
}

function cleanName(raw: string) {
  return raw.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 16);
}

type Rounds = 5 | 8 | 10;

type Screen =
  | { name: "home" }
  | { name: "solo"; player: string; rounds: Rounds; key: number }
  | { name: "group"; player: string; room: string; isHost: boolean; rounds: Rounds };

const primary =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brass px-5 text-base font-semibold text-ink disabled:opacity-40";
const secondary =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-line bg-inset px-5 text-base font-semibold text-cream disabled:opacity-40";
const field = "h-12 w-full rounded-2xl border border-line bg-ink px-4 text-base text-cream outline-none";

export function SoundsLikeApp() {
  const [myCode, setMyCode] = useState<string | null>(null);
  const [player, setPlayer] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [rounds, setRounds] = useState<Rounds>(8);
  const [formError, setFormError] = useState<string | null>(null);
  const [best, setBest] = useState<{ correct: number; total: number } | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: "home" });

  useEffect(() => {
    setMyCode(makeRoomCode());
    const query = new URLSearchParams(window.location.search).get("room");
    if (query && /^[A-Za-z0-9]{7}$/.test(query)) setJoinCode(query.toUpperCase());
    const raw = localStorage.getItem("sounds-like-best");
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { correct: number; total: number };
      if (Number.isFinite(parsed.correct) && Number.isFinite(parsed.total)) setBest(parsed);
    } catch {
      /* ignore a bad save */
    }
  }, []);

  if (screen.name === "solo") {
    return (
      <SoloGame
        key={screen.key}
        name={screen.player}
        rounds={screen.rounds}
        onExit={() => setScreen({ name: "home" })}
        onAgain={() => setScreen({ ...screen, key: screen.key + 1 })}
      />
    );
  }

  if (screen.name === "group") {
    return (
      <GroupRoom
        room={screen.room}
        name={screen.player}
        isHost={screen.isHost}
        rounds={screen.rounds}
        onExit={() => setScreen({ name: "home" })}
      />
    );
  }

  const name = cleanName(player);
  const typed = joinCode.trim().toUpperCase();
  const joiningOther = /^[A-Z0-9]{7}$/.test(typed) && typed !== myCode;
  const ready = !!myCode && name.length > 0;
  const cells = (myCode ?? "·······").split("");

  function startSolo() {
    if (!ready || !myCode) return;
    setFormError(null);
    unlockAudio();
    setScreen({ name: "solo", player: name, rounds, key: 0 });
  }

  function startGroup() {
    if (!ready || !myCode) return;
    const code = (typed || myCode).toUpperCase();
    if (!/^[A-Z0-9]{7}$/.test(code)) {
      setFormError("Use the 7-character code, or leave it blank to host yours.");
      return;
    }
    setFormError(null);
    unlockAudio();
    setScreen({ name: "group", player: name, room: code, isHost: code === myCode, rounds });
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-8 px-5 py-8 md:grid md:grid-cols-2 md:items-center md:gap-16 md:px-10">
      <section className="flex flex-col gap-6">
        <div>
          <p className="text-sm font-medium tracking-widest text-muted uppercase">A listening game</p>
          <h1 className="mt-2 font-display text-5xl text-cream sm:text-6xl">Sounds Like</h1>
          <p className="mt-3 max-w-md text-base text-muted">
            Five seconds of a song from Sing Out Joyfully. Then you name its number.
          </p>
        </div>
        <div className="disc disc-lg hidden md:block" aria-hidden="true">
          <span className="disc-mark">SL</span>
        </div>
        <ol className="flex flex-col gap-3 text-base text-cream">
          <li className="flex gap-3">
            <span className="font-display text-brass">1</span>
            Hear a five-second clip.
          </li>
          <li className="flex gap-3">
            <span className="font-display text-brass">2</span>
            Enter the song number.
          </li>
          <li className="flex gap-3">
            <span className="font-display text-brass">3</span>
            Keep score alone, or share a room.
          </li>
        </ol>
        {best ? (
          <p className="text-sm text-muted">
            Best solo run: {best.correct} of {best.total}
          </p>
        ) : null}
      </section>

      <section className="flex flex-col gap-5 rounded-3xl border border-line bg-panel p-5 sm:p-7">
        <div>
          <p className="text-sm text-muted">Your room code</p>
          <div className="mt-3 grid grid-cols-7 gap-1.5" aria-label={myCode ? `Room code ${myCode}` : "Creating a room code"}>
            {cells.map((cell, index) => (
              <span
                key={index}
                className="flex h-14 items-center justify-center rounded-lg bg-ink font-display text-2xl text-brass"
              >
                {cell}
              </span>
            ))}
          </div>
        </div>

        <label className="flex flex-col gap-2 text-sm font-medium text-muted" htmlFor="player-name">
          Your name
          <input
            id="player-name"
            value={player}
            maxLength={16}
            autoComplete="nickname"
            placeholder="What friends call you"
            className={field}
            onChange={(event) => setPlayer(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") startGroup();
            }}
          />
        </label>

        <label className="flex flex-col gap-2 text-sm font-medium text-muted" htmlFor="join-code">
          Join a code
          <input
            id="join-code"
            value={joinCode}
            maxLength={7}
            autoComplete="off"
            placeholder="Leave blank to host yours"
            className={`${field} font-display tracking-widest uppercase`}
            onChange={(event) => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7))}
          />
        </label>

        <div>
          <p className="text-sm font-medium text-muted">{joiningOther ? "The host picks the length" : "How many songs"}</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {([5, 8, 10] as const).map((count) => (
              <button
                key={count}
                type="button"
                disabled={joiningOther}
                aria-pressed={rounds === count}
                onClick={() => setRounds(count)}
                className={`h-11 rounded-full border text-sm font-semibold ${
                  rounds === count && !joiningOther
                    ? "border-brass bg-brass text-ink"
                    : "border-line bg-inset text-cream"
                } disabled:opacity-40`}
              >
                {count}
              </button>
            ))}
          </div>
        </div>

        {formError ? <p className="text-sm text-cream">{formError}</p> : null}

        <div className="flex flex-col gap-3">
          <button id="btn-group" type="button" className={primary} disabled={!ready} onClick={startGroup}>
            <Users className="size-4" />
            {joiningOther ? "Join room" : "Play together"}
          </button>
          <button id="btn-solo" type="button" className={secondary} disabled={!ready} onClick={startSolo}>
            <Headphones className="size-4" />
            Play solo
          </button>
        </div>
        <p className="text-xs leading-relaxed text-muted">
          Clips stream from the public Sing Out Joyfully recordings on JW.ORG. This fan game is not affiliated
          with Watch Tower.
        </p>
      </section>
    </main>
  );
}
