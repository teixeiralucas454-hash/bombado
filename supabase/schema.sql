-- Esquema da app Bombado. Cada pessoa só lê e escreve o seu progresso (RLS).

create table if not exists public.progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.progress enable row level security;

drop policy if exists "progress: o próprio" on public.progress;
create policy "progress: o próprio" on public.progress
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Projetos novos não dão acesso à API por defeito: as regras RLS acima continuam a limitar cada linha.
grant select, insert, update, delete on public.progress to authenticated;
