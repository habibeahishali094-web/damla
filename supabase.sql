-- Damla: Supabase SQL Editor'de bir kez çalıştır.
-- Her kullanıcının tek bir tuvali var; RLS sayesinde herkes YALNIZCA kendi satırını görebilir (Z1).
create table if not exists public.canvases (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  state      jsonb not null default '{"version":1,"boxes":[],"links":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.canvases enable row level security;

drop policy if exists "kendi tuvalini oku"      on public.canvases;
drop policy if exists "kendi tuvalini ekle"     on public.canvases;
drop policy if exists "kendi tuvalini guncelle" on public.canvases;

create policy "kendi tuvalini oku"      on public.canvases for select using (auth.uid() = user_id);
create policy "kendi tuvalini ekle"     on public.canvases for insert with check (auth.uid() = user_id);
create policy "kendi tuvalini guncelle" on public.canvases for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
