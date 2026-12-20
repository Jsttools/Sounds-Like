create table if not exists sl_clips (
  id text primary key,
  playlist_id text not null,
  position integer not null,
  song_number integer not null,
  title text not null,
  audio_url text not null,
  start_sec double precision not null,
  duration_sec double precision not null,
  audio_bytes integer not null,
  reveal_after timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists sl_clips_playlist_idx on sl_clips (playlist_id, position);
