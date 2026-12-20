import { songs, type Song } from "@/data/songs";

export type StaticClip = {
  id: string;
  songNumber: number;
  title: string;
  url: string;
  startSec: number;
};

function rid(len: number) {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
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

export function createStaticPlaylist(rounds: number): StaticClip[] {
  const chosen = pickSongs(rounds);
  return chosen.map((song) => ({
    id: rid(12),
    songNumber: song.n,
    title: song.title,
    url: song.url,
    startSec: startFor(song),
  }));
}
