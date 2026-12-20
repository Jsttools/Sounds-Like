import { useEffect, useState } from "react";
import { Headphones } from "lucide-react";
import { unlockAudio } from "./audio";
import { StaticSoloGame } from "./static-solo";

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

type Screen = { name: "home" } | { name: "solo"; player: string; rounds: Rounds; key: number };

const primary =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brass px-5 text-base font-semibold text-ink disabled:opacity-40";
const field = "h-12 w-full rounded-2xl border border-line bg-ink px-4 text-base text-cream outline-none";

export function StaticSoundsApp() {
  const [myCode, setMyCode] = useState<string | null>(null);
  const [player, setPlayer] = useState("");
  const [rounds, setRounds] = useState<Rounds>(8);
  const [best, setBest] = useState<{ correct: number; total: number } | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: "home" });

  useEffect(() => {
    setMyCode(makeRoomCode());
    const raw = localStorage.getItem("sounds-like-best");
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { correct: number; total: number };
      if (Number.isFinite(parsed.correct) && Number.isFinite(parsed.total)) setBest(parsed);
    } catch {
      /* ignore */
    }
  }, []);

  if (screen.name === "solo") {
    return (
      <StaticSoloGame
        key={screen.key}
        name={screen.player}
        rounds={screen.rounds}
        onExit={() => setScreen({ name: "home" })}
        onAgain={() => setScreen({ ...screen, key: screen.key + 1 })}
      />
    );
  }

  const name = cleanName(player);

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-6 px-5 py-10">
      <div className="text-center">
        <h1 className="font-display text-5xl font-semibold tracking-tight text-cream">Sounds Like</h1>
        <p className="mt-2 text-base text-muted">5 seconds. Guess the song number.</p>
      </div>

      {myCode && (
        <div className="rounded-3xl border border-line bg-panel p-5 text-center">
          <p className="text-xs uppercase tracking-widest text-muted">Your room code</p>
          <p className="mt-1 font-display text-4xl font-semibold tracking-widest text-brass">{myCode}</p>
          <p className="mt-2 text-sm text-muted">Share this for group play on the full app.</p>
        </div>
      )}

      <div className="space-y-4">
        <input
          className={field}
          placeholder="Your name"
          value={player}
          onChange={(e) => setPlayer(e.target.value)}
          maxLength={16}
          autoComplete="off"
        />
        <div className="flex gap-2">
          {([5, 8, 10] as const).map((n) => (
            <button
              key={n}
              type="button"
              className={`h-10 flex-1 rounded-full text-sm font-semibold ${
                rounds === n ? "bg-brass text-ink" : "border border-line bg-inset text-cream"
              }`}
              onClick={() => setRounds(n)}
            >
              {n} songs
            </button>
          ))}
        </div>
        <button
          type="button"
          className={primary}
          disabled={!name}
          onClick={() => {
            unlockAudio();
            setScreen({ name: "solo", player: name, rounds, key: 1 });
          }}
        >
          <Headphones className="size-5" />
          Play solo
        </button>
      </div>

      {best && (
        <p className="text-center text-sm text-muted">
          Best: {best.correct}/{best.total}
        </p>
      )}

      <p className="text-center text-xs text-muted">
        Solo play works here. Group rooms need the full server version.
      </p>
    </div>
  );
}
