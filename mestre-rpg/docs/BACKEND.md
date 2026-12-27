# Backend (fase 2) · contrato

Estado em 27/12/2026: cota diária, bônus e anúncio foram removidos; não há limite de jogadas. Ver a seção "Verificado" antes de confiar em qualquer parte.

## O que existe

| Parte | Caminho | Verificado |
|---|---|---|
| Regras do servidor (partida, teto de IA, texto livre) | `packages/backend/src/service.ts` | `service.test.ts` |
| Portas de persistência (interfaces) | `packages/backend/src/store.ts` | tipos OK (`tsc`) |
| Implementação em memória | `packages/backend/src/memoria.ts` | testes |
| API HTTP local (node:http, sem framework) | `packages/backend/src/http.ts` | 5 testes de ponta a ponta (porta livre) |
| Servidor local | `npm run servidor` (porta 8787, só 127.0.0.1) | não testado manualmente |
| Esquema Postgres | `supabase/migrations/0001_init.sql` | **NÃO executado** (sem Postgres) |
| Adaptador Supabase (store real) | não existe | — |
| Edge Function (Deno) | não existe | — |

## Endpoints (JSON; `x-user-id` obrigatório em dev)

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| POST | `/api/partidas` | `{campaignId, name, classId, raceId, aparencia?}` | 201 `{campaignId, version, state, view}` · 409 se já existe |
| GET | `/api/partidas/:campanha` | — | 200 `{campaignId, version, state, view}` · 404 |
| POST | `/api/partidas/:campanha/escolha` | `{optionId, version}` | 200 com `events` · 409 `{versaoAtual}` · 400 regra |
| POST | `/api/partidas/:campanha/combate` | `{acao: iniciar\|atacar\|hab:<id>\|pocao\|item:<id>\|fugir, alvo?, version}` | igual a `escolha` |
| POST | `/api/partidas/:campanha/roupa` | `{aparencia, version}` | partida; troca só roupa, arma, escudo e suas cores; 400 em combate ou sem a armadura |
| POST | `/api/partidas/:campanha/texto-livre` | `{texto, version}` | 200 `{kind: encaixe\|combate\|mestre\|recusado, save?, message?}` |
| POST | `/api/partidas/:campanha/nivel` | `{atributo, habilidade?, version}` | igual a `escolha`; 400 sem nível para escolher |

Regras:
- `aparencia` é só visual (criador): valores simples, um nível de objeto, até 60 campos. O motor e a IA não leem.
- O servidor **nunca** aceita o estado do jogador: só a escolha e a versão que o cliente viu.
- Versão diferente da gravada → 409. Dois dispositivos não se sobrescrevem.
- Texto livre: sem limite. Sem IA, com erro dela ou com o teto do dia atingido, responde o Mestre local do motor. `recusado` só para texto vazio, longo ou aventura terminada.
- Teto diário de IA (`AI_BUDGET_DIARIO_CENTAVOS`): a reserva é atômica (`reservar`) e é liberada se a chamada falhar.
- A semente da partida é gerada pelo servidor. A resposta **nunca** traz `state.rng`.
- Custo por chamada (`AI_CUSTO_CHAMADA_CENTAVOS`, padrão 10) é **placeholder**, não medido.

## Esquema (`0001_init.sql`)

- `saves(user_id, campaign_id, version, state jsonb)`, PK composta.
- `ai_usage(user_id, day, cents)`.
- `mestre_cache(key, value)`.
- RLS ligado em tudo. Cliente lê só a própria partida; **nenhuma escrita de cliente**.

## Autenticação (decidir antes da produção)

- Dev: cabeçalho `x-user-id`. **Qualquer um pode se passar por outro.** Só local.
- Produção: o id vem do JWT do Supabase Auth (login anônimo, depois vínculo com Google/Apple, GDD 1).

## Não verificado (lista honesta)

1. O SQL nunca rodou. Pode ter erro de sintaxe ou de RLS. Validar num Postgres descartável antes de qualquer projeto na nuvem.
2. O adaptador Supabase não existe. A interface `SaveStore` precisa de uma implementação sobre `saves` com `version`.
3. A Edge Function não existe. `providerFromEnv` lê `process.env`; no Deno precisa de `Deno.env`.
4. Nenhuma chamada real à IA foi feita.

## Riscos conhecidos

- **Teto de IA:** a reserva é atômica no store em memória (teste com 5 pedidos paralelos). A versão SQL (`insert … on conflict do update … where … returning`) ainda não existe: tarefa 5.
- **Sem teto global nem rate limit:** o teto de IA é por conta, e conta anônima é grátis. Antes de produção: limite por origem e teto global.
- **Policy `saves_select_own` expõe o `state` cru, com `rng`:** o jogador pode ver a semente pelo PostgREST. Corrigir na tarefa 5 (view sem `rng`).
- **Dia em UTC:** `current_date` e `new Date().toISOString()` usam UTC. Brasil é UTC-3: o "dia" vira às 21h. Decidir se é aceitável.
