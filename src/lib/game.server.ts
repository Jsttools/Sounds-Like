import { getSql } from "@/lib/db";
import { songs, type Song } from "@/data/songs";

const ID_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export type GradeResult =
  | { ready: false }
  | { ready: true; correct: boolean; songNumber: number; title: string };

function rid(len: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let out = "";
  for (const b of bytes) out += ID_ALPHABET[b % ID_ALPHABET.length];
  return out;
}

function pickSongs(count: number): Song[] {
  const pool = songs.slice();
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0]! % (i + 1);
    const swap = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = swap;
  }
  return pool.slice(0, count);
}

function startFor(song: Song): number {
  const latest = Math.max(0, song.dur - 6);
  const usable = song.starts.filter((t) => t >= 6 && t < latest);
  const pool = usable.length > 0 ? usable : [Math.min(8, latest)];
  const i = crypto.getRandomValues(new Uint32Array(1))[0]! % pool.length;
  return Math.round(pool[i]! * 10) / 10;
}

function allowedAudioUrl(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "cfp2.jw-cdn.org" && parsed.pathname.endsWith(".mp3");
  } catch {
    return false;
  }
}

export async function makePlaylist(rounds: number) {
  const sql = await getSql();
  await sql.query(`delete from sl_clips where created_at < now() - interval '2 days'`);
  const chosen = pickSongs(rounds);
  const playlistId = rid(12);
  const clips: { id: string }[] = [];
  for (let position = 0; position < chosen.length; position += 1) {
    const song = chosen[position]!;
    const id = rid(12);
    await sql.query(
      `insert into sl_clips (
         id, playlist_id, position, song_number, title, audio_url, start_sec, duration_sec, audio_bytes
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, playlistId, position, song.n, song.title, song.url, startFor(song), song.dur, song.bytes],
    );
    clips.push({ id });
  }
  return { playlistId, clips };
}

export async function beginClip(clipId: string) {
  const sql = await getSql();
  const rows = await sql.query<{ id: string }>(
    `update sl_clips
        set reveal_after = now() + interval '4.5 seconds'
      where id = $1 and reveal_after is null
      returning id`,
    [clipId],
  );
  if (rows.length === 0) {
    const exists = await sql.query<{ id: string }>(`select id from sl_clips where id = $1`, [clipId]);
    if (exists.length === 0) throw new Error("That clip is gone. Start a new playlist.");
  }
  return { ok: true as const };
}

export async function gradeGuess(clipId: string, guess: number): Promise<GradeResult> {
  const sql = await getSql();
  const rows = await sql.query<{ song_number: number; title: string; ready: number }>(
    `select song_number, title,
            case when reveal_after is not null and reveal_after <= now() then 1 else 0 end as ready
       from sl_clips where id = $1`,
    [clipId],
  );
  const row = rows[0];
  if (!row) throw new Error("That clip is gone. Start a new playlist.");
  if (Number(row.ready) !== 1) return { ready: false };
  const songNumber = Number(row.song_number);
  return {
    ready: true,
    correct: guess === songNumber,
    songNumber,
    title: String(row.title),
  };
}

function alignMp3(buf: Uint8Array): Uint8Array {
  const limit = Math.min(buf.length - 1, 8192);
  for (let i = 0; i < limit; i += 1) {
    if (buf[i] === 0xff && (buf[i + 1]! & 0xe0) === 0xe0) return buf.slice(i);
  }
  return buf.slice();
}

export async function clipResponse(clipId: string): Promise<Response> {
  if (!/^[a-z0-9]{8,24}$/.test(clipId)) return new Response("Not found", { status: 404 });
  const sql = await getSql();
  const rows = await sql.query<{
    audio_url: string;
    start_sec: number;
    duration_sec: number;
    audio_bytes: number;
  }>(
    `select audio_url, start_sec, duration_sec, audio_bytes from sl_clips where id = $1`,
    [clipId],
  );
  const clip = rows[0];
  if (!clip || !allowedAudioUrl(clip.audio_url)) return new Response("Not found", { status: 404 });

  const bytes = Number(clip.audio_bytes);
  const duration = Number(clip.duration_sec);
  const startSec = Number(clip.start_sec);
  if (!bytes || !duration) return new Response("Bad clip", { status: 500 });

  const bps = bytes / duration;
  const startByte = Math.max(0, Math.floor(startSec * bps) - 2048);
  const endByte = Math.min(bytes - 1, startByte + Math.ceil(bps * 6.8) + 4096);
  const upstream = await fetch(clip.audio_url, {
    headers: { Range: `bytes=${startByte}-${endByte}` },
    signal: AbortSignal.timeout(15000),
  });
  const length = Number(upstream.headers.get("content-length") || 0);
  if ((upstream.status !== 206 && upstream.status !== 200) || length > 400_000) {
    await upstream.body?.cancel();
    return new Response("The recording could not be read.", { status: 502 });
  }
  const raw = new Uint8Array(await upstream.arrayBuffer());
  const sliced = alignMp3(raw);
  const body = sliced.buffer.slice(
    sliced.byteOffset,
    sliced.byteOffset + sliced.byteLength,
  ) as ArrayBuffer;
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "audio/mpeg",
      "content-length": String(sliced.byteLength),
      "cache-control": "private, max-age=86400",
    },
  });
}
