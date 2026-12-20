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

-- Carteira de texto livre (cota diária + bônus de anúncios e compras).
create table public.quota_wallets (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  day         date not null default current_date,
  used_today  integer not null default 0 check (used_today >= 0),
  ads_today   integer not null default 0 check (ads_today >= 0),
  bonus       integer not null default 0 check (bonus >= 0)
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
alter table public.quota_wallets  enable row level security;
alter table public.ai_usage       enable row level security;
alter table public.mestre_cache   enable row level security;

-- Jogador lê só a própria partida. Nenhuma policy de escrita para "authenticated".
create policy saves_select_own on public.saves
  for select to authenticated using (auth.uid() = user_id);

-- Carteira: o jogador vê o próprio saldo. Escrita só pelo servidor.
create policy wallet_select_own on public.quota_wallets
  for select to authenticated using (auth.uid() = user_id);

-- ai_usage e mestre_cache: sem policy nenhuma para clientes (RLS ligado, nada liberado).

-- Consome 1 crédito de forma ATÔMICA: diário primeiro, depois bônus.
-- O UPDATE com WHERE é reavaliado sobre a linha já travada, então duas chamadas
-- simultâneas não gastam o mesmo último crédito.
create or replace function public.consume_quota(p_user uuid, p_daily_free integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  ok boolean;
begin
  insert into public.quota_wallets (user_id) values (p_user) on conflict (user_id) do nothing;

  -- Virada de dia: zera contadores diários.
  update public.quota_wallets
     set used_today = case when day = current_date then used_today else 0 end,
         ads_today  = case when day = current_date then ads_today  else 0 end,
         day        = current_date
   where user_id = p_user and day <> current_date;

  update public.quota_wallets
     set used_today = case when used_today < p_daily_free then used_today + 1 else used_today end,
         bonus      = case when used_today < p_daily_free then bonus else bonus - 1 end
   where user_id = p_user and (used_today < p_daily_free or bonus > 0)
  returning true into ok;

  return coalesce(ok, false);
end;
$$;

-- Defesa em profundidade: nenhuma tabela é acessível a anon/authenticated além das policies de leitura.
revoke all on public.saves, public.quota_wallets, public.ai_usage, public.mestre_cache from anon, authenticated;
grant select on public.saves, public.quota_wallets to authenticated;

-- Anúncio recompensado: +1 de bônus, até o teto diário. Atômico como o consumo.
create or replace function public.grant_ad(p_user uuid, p_ads_per_day integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  ok boolean;
begin
  insert into public.quota_wallets (user_id) values (p_user) on conflict (user_id) do nothing;

  update public.quota_wallets
     set ads_today = case when day = current_date then ads_today else 0 end,
         used_today = case when day = current_date then used_today else 0 end,
         day = current_date
   where user_id = p_user and day <> current_date;

  update public.quota_wallets
     set ads_today = ads_today + 1,
         bonus = bonus + 1
   where user_id = p_user and ads_today < p_ads_per_day
  returning true into ok;

  return coalesce(ok, false);
end;
$$;

-- As funções de cota só podem ser chamadas pelo servidor, nunca pelo cliente.
revoke all on function public.consume_quota(uuid, integer) from public, anon, authenticated;
revoke all on function public.grant_ad(uuid, integer) from public, anon, authenticated;
