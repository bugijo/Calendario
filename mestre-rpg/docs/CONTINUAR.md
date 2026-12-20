# Passagem de bastão (para a sessão local)

Contexto: RPG de texto para celular com Mestre de IA (narrativa híbrida: roteiro pronto + texto livre limitado).
**Leia primeiro `docs/HISTORICO.md`** (toda a conversa e as decisões desde o começo), depois `docs/GDD.md` (design completo) e `docs/ARTE-teste-de-estilo.md` (teste de arte).

## Decisões e preferências do usuário (combinadas no chat anterior)
- Inspiração analisada: "Master of Dungeon: AI Text RPG" (Bitforge). Queixas dos jogadores que devemos resolver:
  poucas ações grátis por dia, narrador que esquece acordos, história repetitiva que não anda,
  bug de travar depois da batalha, conta perdida ao reinstalar.
- Modelo de negócio: NÃO cobrar por clique. Jogo grátis generoso para criar vínculo (campanhas grátis
  curtas e completas). Receita principal = vender campanhas maiores; secundária = classes/raças premium,
  pacotes de texto livre, ações especiais e +1 texto livre por anúncio recompensado (opcional, escolha do jogador).
- Ações rápidas (botões) ilimitadas e sem IA; texto livre limitado (~15/dia, até 200 caracteres).
- Cuidado constante com custo de IA: o jogo grátis não pode virar prejuízo.
- Tema 1: fantasia clássica (compatível com o SRD 5.x; nada fora do SRD, nem o nome D&D).
  Se der certo, outros temas (ex.: paranormal) com o mesmo motor, só trocando regras, histórias e arte.
- Tecnologia decidida: TypeScript em tudo; app em React Native (Expo); servidor Supabase.
- IA para testes: OpenRouter com modelo grátis. Futuro: talvez um modelo próprio pequeno, treinado só para mestrar.
- Arte: gerada pelo usuário no Gemini (plano pago), pelo navegador. O Claude abre o Gemini, pede as imagens,
  clica em baixar (salva sozinho na pasta Downloads) e depois organiza as pastas. Escolher o estilo ANTES de
  produzir em massa. Recomendação anterior: estilo E (graphic novel com cel-shading); a decisão é do usuário.
- O usuário escreve em português, de forma rápida e informal; responder em português do Brasil, simples e direto.

## Estado atual
- Motor em TypeScript pronto e testado (`npm install && npm test` → 18 testes; `npm run jogar` joga no terminal).
- Campanha grátis de exemplo: `content/campaigns/a-mina-silenciosa.json`.
- Provedores de IA: OpenRouter (teste grátis), Gemini, Claude e simulado (`packages/engine/src/mestre/providers.ts`).

## Próxima tarefa: escolher o estilo de arte
1. Abrir o Gemini no navegador (conta do usuário, plano pago).
2. Para cada estilo (A, B, C, E) da ficha, gerar os 3 temas: bloco de ESTILO + TEMA, uma imagem por mensagem.
3. Baixar cada imagem (vai para a pasta Downloads) e mover para `content/art/teste-estilo/` com os nomes
   `estilo-A-retrato.png`, `estilo-A-cena.png`, `estilo-A-criatura.png` etc.
4. Montar uma página de comparação lado a lado (os 4 estilos × 3 temas) para o usuário escolher.
5. Depois da escolha: fixar o guia de arte, a lista de imagens da campanha 1 e a organização das pastas (ver o fim da ficha).

## Depois
- Testar o Mestre com um modelo grátis do OpenRouter (pedir ao usuário que coloque a chave numa variável de ambiente, nunca no chat).
- Fase 1 do roadmap: app Expo jogável offline.
