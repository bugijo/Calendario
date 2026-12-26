# Backend (fase 2) · contrato

Estado em 20/12/2026. Ver a seção "Verificado" antes de confiar em qualquer parte.

## O que existe

| Parte | Caminho | Verificado |
|---|---|---|
| Regras do servidor (partida, cota, teto de IA, texto livre) | `packages/backend/src/service.ts` | 19 testes em `service.test.ts` (43 no total do `npm test`, com o motor) |
| Portas de persistência (interfaces) | `packages/backend/src/store.ts` | tipos OK (`tsc`) |
| Implementação em memória | `packages/backend/src/memoria.ts` | testes |
| API HTTP local (node:http, sem framework) | `packages/backend/src/http.ts` | 5 testes de ponta a ponta (porta livre) |
| Servidor local | `npm run servidor` (porta 8787, só 127.0.0.1) | não testado manualmente |
| Esquema Postgres + funções de cota | `supabase/migrations/0001_init.sql` | **NÃO executado** (sem Postgres) |
| Adaptador Supabase (store real) | não existe | — |
| Edge Function (Deno) | não existe | — |

## Endpoints (JSON; `x-user-id` obrigatório em dev)

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| POST | `/api/partidas` | `{campaignId, name, classId, raceId, aparencia?}` | 201 `{campaignId, version, state, view}` · 409 se já existe |
| GET | `/api/partidas/:campanha` | — | 200 `{campaignId, version, state, view}` · 404 |
| POST | `/api/partidas/:campanha/escolha` | `{optionId, version}` | 200 com `events` · 409 `{versaoAtual}` · 400 regra |
| POST | `/api/partidas/:campanha/combate` | `{acao: atacar\|pocao\|fugir, version}` | igual a `escolha` |
| POST | `/api/partidas/:campanha/roupa` | `{aparencia, version}` | partida; troca só roupa, arma, escudo e suas cores; 400 em combate ou sem a armadura |
| POST | `/api/partidas/:campanha/texto-livre` | `{texto, version}` | 200 `{kind: encaixe\|mestre\|recusado, save?, message?}` |
| GET | `/api/quota` | — | `{dailyLeft, bonus, adsLeft}` |
| POST | `/api/anuncio` | — | `{concedido}` |

Regras:
- `aparencia` é só visual (criador): valores simples, um nível de objeto, até 60 campos. O motor e a IA não leem.
- O servidor **nunca** aceita o estado do jogador: só a escolha e a versão que o cliente viu.
- Versão diferente da gravada → 409. Dois dispositivos não se sobrescrevem.
- Texto livre: confere cota **antes** de chamar a IA. Sem crédito, a IA não é chamada.
- Teto diário de IA (`AI_BUDGET_DIARIO_CENTAVOS`): a reserva é atômica (`reservar`) e é liberada se a chamada falhar.
- A semente da partida é gerada pelo servidor. A resposta **nunca** traz `state.rng`.
- Custo por chamada (`AI_CUSTO_CHAMADA_CENTAVOS`, padrão 10) é **placeholder**, não medido.

## Esquema (`0001_init.sql`)

- `saves(user_id, campaign_id, version, state jsonb)`, PK composta.
- `quota_wallets(user_id, day, used_today, ads_today, bonus)`.
- `ai_usage(user_id, day, cents)`.
- `mestre_cache(key, value)`.
- RLS ligado em tudo. Cliente lê só a própria partida e a própria carteira; **nenhuma escrita de cliente**.
- `consume_quota` e `grant_ad`: uma instrução `UPDATE … WHERE` com a condição de crédito, sem ler-depois-escrever.
  Executam como `security definer`, sem permissão para `anon` nem `authenticated`.

## Autenticação (decidir antes da produção)

- Dev: cabeçalho `x-user-id`. **Qualquer um pode se passar por outro.** Só local.
- Produção: o id vem do JWT do Supabase Auth (login anônimo, depois vínculo com Google/Apple, GDD 1).

## Não verificado (lista honesta)

1. O SQL nunca rodou. Pode ter erro de sintaxe ou de RLS. Validar num Postgres descartável antes de qualquer projeto na nuvem.
2. O adaptador Supabase não existe. A interface `SaveStore` precisa de uma implementação sobre `saves` com `version`.
3. A Edge Function não existe. `providerFromEnv` lê `process.env`; no Deno precisa de `Deno.env`.
4. Nenhuma chamada real à IA foi feita.

## Riscos conhecidos

- **Crédito gasto e gravação perdida (compensação parcial, não transação):** o motor consome o crédito antes de gravar. Se outra escolha chegar entre a leitura e a gravação, a gravação dá 409 e o crédito sairia.
  - **Feito (`service.ts`, `textoLivre`):** o serviço conta o consumo feito pelo motor e chama `refund` (porta `QuotaRefund` em `store.ts`) quando a gravação dá 409 ou quando algo falha depois do consumo (ex.: cache). Testes em `service.test.ts`: 2 falham sem a correção (409 e falha do cache); os outros são guardas (IA com falha não gasta, gravação OK não devolve, erro que não é 409 não devolve, falha do refund não esconde o 409).
  - **Não feito:**
    1. O `QuotaService` do engine não tem `refund`. O `MemoryQuota` (usado por `main.ts` e pelos testes do `http.ts`) não devolve: no servidor local o 409 ainda gasta o crédito. Corrigir de verdade exige `refund` no engine (fora do escopo desta tarefa).
    2. `refund_quota` no SQL (`supabase/migrations/0001_init.sql`) não existe; a parte SQL da tarefa 6 continua aberta.
    3. Erro de gravação que não é 409 não devolve: pode ter gravado (resultado incerto). Vale o mesmo para timeout.
    4. Não é atômico: se o refund falhar, o crédito fica gasto e só um `console.error` registra. Revisão manual.
    5. O refund não sabe de qual saldo saiu o crédito: a implementação de teste devolve ao diário se houve uso hoje, senão ao bônus. Um refund com a cota já rolada para outro dia (UTC) pode devolver no dia errado. O `refund_quota` em SQL precisa registrar a origem do crédito.
- **Teto de IA:** a reserva é atômica no store em memória (teste com 5 pedidos paralelos). A versão SQL (`insert … on conflict do update … where … returning`) ainda não existe: tarefa 5.
- **Atomicidade do `consume_quota` não verificada:** é uma instrução `UPDATE … WHERE` só por leitura do SQL. Só a tarefa 4 (Postgres real) prova.
- **Anúncio sem prova:** `/api/anuncio` concede bônus a qualquer chamada autenticada. Antes de produção: callback verificado do provedor de anúncio.
- **Sem teto global nem rate limit:** cada conta anônima nova ganha 15 créditos. Antes de produção: limite por origem e teto global.
- **Policy `saves_select_own` expõe o `state` cru, com `rng`:** o jogador pode ver a semente pelo PostgREST. Corrigir na tarefa 5 (view sem `rng`).
- **Dia em UTC:** `current_date` e `new Date().toISOString()` usam UTC. Brasil é UTC-3: o "dia" vira às 21h. Decidir se é aceitável.
