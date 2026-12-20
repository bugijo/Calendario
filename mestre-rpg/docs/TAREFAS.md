# Backlog do backend (fase 2)

Status: ✅ feito · 🔄 em andamento · ⏳ pendente · 🚫 bloqueado (motivo).
Cada tarefa lista o tipo de agente, os arquivos que toca e as dependências.
Para retomar: pegue a primeira ⏳ sem dependência pendente.

| # | Tarefa | Agente | Arquivos | Depende de | Status |
|---|---|---|---|---|---|
| 1 | Regras do servidor + portas + testes em memória | backend | `packages/backend/src/{service,store,memoria}.ts`, `test/service.test.ts` | — | ✅ |
| 2 | API HTTP local + servidor + testes | backend | `packages/backend/src/{http,main}.ts`, `test/http.test.ts` | 1 | ✅ |
| 3 | Esquema Postgres + funções atômicas de cota | banco-dados | `supabase/migrations/0001_init.sql` | — | ✅ escrito · ⏳ validar |
| 4 | Validar o SQL em Postgres descartável (teste de concorrência do `consume_quota`) | banco-dados | `supabase/migrations/`, script de teste | 3 | 🚫 precisa de Docker com imagem Postgres (download: pedir aprovação) |
| 5 | Adaptador Postgres do `SaveStore`, `QuotaService` e `AiUsageStore` (reserva atômica do teto; view de partida sem `rng`) | backend | `packages/backend/src/supabase/*.ts`, `0001_init.sql` | 3, 4 | ⏳ |
| 6 | Função `refund_quota` e uso no serviço em caso de conflito | backend + banco-dados | `0001_init.sql`, `service.ts` | 3 | ⏳ |
| 7 | Autenticação real pelo JWT (substituir `x-user-id`) | seguranca-app + backend | `http.ts` | projeto Supabase | 🚫 precisa criar projeto Supabase (custo: pedir aprovação) |
| 8 | Edge Function `mestre` (Deno) com `Deno.env` | backend | `supabase/functions/mestre/index.ts` | 5, 7 | ⏳ depende de Deno/Supabase CLI |
| 9 | Chave da IA como segredo da função (nunca no código) | seguranca-app | — | 8 | 🚫 usuário precisa definir a chave |
| 10 | Medir custo real por chamada e trocar o placeholder | qa-evidencias | `docs/BACKEND.md` | 8 | 🚫 precisa de chamada real à IA |
| 11 | Revisão de segurança (RLS, anti-trapaça, segredos) | seguranca-app | todos os de cima | 3, 5 | ✅ 1ª rodada (seed, rng, teto atômico, null, hasOwn, revoke corrigidos) · ⏳ reteste após tarefa 5 |
| 11b | Anúncio verificado e teto global / rate limit | seguranca-app | `http.ts`, SQL | 7 | ⏳ depende de provedor de anúncio |
| 12 | Revisão de evidências: o que está testado de verdade | qa-evidencias | — | 1–2 | ⏳ |
| 13 | Guia de arte fixo (estilo A) | frontend (texto) | `docs/GUIA-ARTE.md` | — | ✅ rascunho · ⏳ fixar após teste de consistência |
| 14 | Manifesto de imagens da campanha 1 | backend | `content/art/manifesto.json` | 13 | ✅ proposta (21 imagens) · ⏳ confirmação do usuário |
| 15 | Gerar imagens no Gemini (agente de navegador) | — | `content/art/<campanha>/` | 13, 14, teste de consistência | 🚫 adiado pelo usuário até o guia e o teste de consistência |

## Pedidos de aprovação pendentes (não fazer sem o "sim" do usuário)
- Criar projeto Supabase na nuvem (tarefas 7, 4): cobra e cria conta.
- Instalar Supabase CLI ou puxar imagem Docker de Postgres (tarefa 4).
- Push para `origin` (commits locais: `3bea1fa`, `4c13c2a`, e os desta sessão).
- Tarefas recorrentes (agendadas): nenhuma criada.
