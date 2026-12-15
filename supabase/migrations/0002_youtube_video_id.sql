-- Enlace de YouTube de cada pieza: se guarda solo el ID del video (llave con la extensión de grabación).
alter table public.pieces
  add column youtube_video_id text
  check (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$');

-- Un mismo video no puede estar en dos piezas del mismo usuario (la extensión necesita una coincidencia única).
create unique index pieces_user_video_uidx
  on public.pieces(user_id, youtube_video_id)
  where youtube_video_id is not null;
