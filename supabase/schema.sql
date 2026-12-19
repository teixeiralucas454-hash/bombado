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

-- Liga de amigos: cada pessoa escreve a sua linha e lê as da sua liga.
create table if not exists public.league_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  league text not null check (league ~ '^[A-Z0-9]{6}$'),
  name text not null check (char_length(name) between 1 and 24),
  week text not null default '',
  week_xp integer not null default 0 check (week_xp >= 0),
  xp integer not null default 0 check (xp >= 0),
  updated_at timestamptz not null default now()
);
create index if not exists league_members_league_idx on public.league_members (league);
alter table public.league_members enable row level security;

-- Função security definer evita recursão nas regras (a regra precisa de saber a liga de quem pede).
create or replace function public.my_league() returns text
language sql stable security definer set search_path = '' as $$
  select league from public.league_members where user_id = (select auth.uid())
$$;
revoke all on function public.my_league() from public, anon;
grant execute on function public.my_league() to authenticated;

drop policy if exists "liga: ler a minha" on public.league_members;
create policy "liga: ler a minha" on public.league_members
  for select to authenticated
  using (league = public.my_league());

drop policy if exists "liga: escrever a minha linha" on public.league_members;
create policy "liga: escrever a minha linha" on public.league_members
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Projetos novos não dão acesso à API por defeito: as regras RLS acima continuam a limitar cada linha.
grant select, insert, update, delete on public.progress to authenticated;
grant select, insert, update, delete on public.league_members to authenticated;
