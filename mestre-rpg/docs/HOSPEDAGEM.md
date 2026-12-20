# Hospedagem · decisão e passos

## Decisão: Render (plano gratuito), serviço web Node
Motivo: roda o servidor Node atual sem reescrever nada, faz deploy direto do GitHub e tem plano gratuito sem cartão para serviços web.
Alternativas descartadas:
- **Cloudflare Workers:** gratuito, mas exige reescrever `node:http` para o modelo `fetch`. Reavaliar se o limite do Render incomodar.
- **Supabase (Edge Functions + Postgres):** é o alvo da fase 2, mas exige criar projeto na nuvem (conta e possível cobrança). Fica para quando você aprovar.
- **Fly.io / Railway:** sem plano gratuito estável hoje para isso.

## Limites do plano gratuito (ver a página de preços do Render antes de depender)
- O serviço **dorme** após ~15 min sem tráfego. A primeira requisição depois demora (cold start).
- **Memória não persiste:** sem banco, as partidas somem a cada reinício. Aceitável só para teste.
- Limite de horas e de memória do plano gratuito.

## Passos
1. (Você) Criar conta em render.com, conectar o GitHub e autorizar o repositório `mestre-rpg`.
2. (Você) No painel, criar o serviço a partir do `render.yaml`.
3. (Você) Quando for usar IA real: adicionar `OPENROUTER_API_KEY` como **segredo** no painel. Não colar no chat nem no repositório.
4. Testar: `GET https://<seu-servico>.onrender.com/api/saude` deve devolver `{"ok":true}`.

## Segurança desta etapa
- Autenticação ainda é o cabeçalho `x-user-id` (inseguro). **Não expor a URL para jogadores reais** até o JWT do Supabase estar no lugar (ver `docs/BACKEND.md`).
