-- mestre-rpg · fase 2 · esquema inicial
-- STATUS: NÃO EXECUTADO. Escrito sem Postgres/Supabase disponível. Validar antes de usar (ver docs/BACKEND.md).
-- Regra: o cliente NUNCA escreve nestas tabelas. Escritas passam pelo servidor (service role).

-- Partida: uma por usuário e campanha. O estado é o JSON do motor (GameState).
create table public.saves (
  user_id     uuid not null references auth.users (id) on delete cascade,
  campaign_id text not null,
  version     integer not null default 1 check (version >= 1),
  state       jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (user_id, campaign_id)
);

-- Gasto de IA por usuário e dia, em centavos (teto diário, GDD 7.2).
create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null,
  cents   integer not null default 0 check (cents >= 0),
  primary key (user_id, day)
);

-- Respostas do Mestre reaproveitáveis (degrau 2 do texto livre).
create table public.mestre_cache (
  key        text primary key,
  value      text not null,
  created_at timestamptz not null default now()
);

alter table public.saves          enable row level security;
alter table public.ai_usage       enable row level security;
alter table public.mestre_cache   enable row level security;

-- Jogador lê só a própria partida. Nenhuma policy de escrita para "authenticated".
create policy saves_select_own on public.saves
  for select to authenticated using (auth.uid() = user_id);

-- ai_usage e mestre_cache: sem policy nenhuma para clientes (RLS ligado, nada liberado).

-- Defesa em profundidade: nenhuma tabela é acessível a anon/authenticated além das policies de leitura.
revoke all on public.saves, public.ai_usage, public.mestre_cache from anon, authenticated;
grant select on public.saves to authenticated;
