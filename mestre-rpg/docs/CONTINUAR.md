# Passagem de bastão (para a sessão local)

Contexto: RPG de texto para celular com Mestre de IA (narrativa híbrida: roteiro pronto + texto livre).
**Leia primeiro `docs/HISTORICO.md`** (toda a conversa e as decisões desde o começo), depois `docs/GDD.md` (design completo) e `docs/ARTE-teste-de-estilo.md` (teste de arte).

## Decisões e preferências do usuário (combinadas no chat anterior)
- Inspiração analisada: "Master of Dungeon: AI Text RPG" (Bitforge). Queixas dos jogadores que devemos resolver:
  poucas ações grátis por dia, narrador que esquece acordos, história repetitiva que não anda,
  bug de travar depois da batalha, conta perdida ao reinstalar.
- Modelo de negócio: NÃO cobrar por clique. Jogo grátis generoso para criar vínculo (campanhas grátis
  curtas e completas). Receita principal = vender campanhas maiores; secundária = classes/raças premium,
  ações especiais.
- **Decisão de 27/12/2026: não limitar jogadas.** Ações prontas e texto livre ilimitados.
- Cuidado constante com custo de IA: o jogo grátis não pode virar prejuízo.
- Tema 1: fantasia clássica (compatível com o SRD 5.x; nada fora do SRD, nem o nome D&D).
  Se der certo, outros temas (ex.: paranormal) com o mesmo motor, só trocando regras, histórias e arte.
- Tecnologia decidida: TypeScript em tudo; app em React Native (Expo); servidor Supabase.
- IA para testes: OpenRouter com modelo grátis. Futuro: talvez um modelo próprio pequeno, treinado só para mestrar.
- Arte: gerada pelo usuário no Gemini (plano pago), pelo navegador. O Claude abre o Gemini, pede as imagens,
  clica em baixar (salva sozinho na pasta Downloads) e depois organiza as pastas. Escolher o estilo ANTES de
  produzir em massa. Recomendação anterior: estilo E (graphic novel com cel-shading); a decisão é do usuário.
- O usuário escreve em português, de forma rápida e informal; responder em português do Brasil, simples e direto.

## Criador de personagem (25/12/2026)
- `content/art/prototipo-camadas/` (servir `content/art` por HTTP: `python3 -m http.server 8791` nessa pasta): criador no estilo The Sims,
  com 7 espécies, 8 classes, 2 corpos, abas com miniaturas, arrastar no rosto e no corpo, desfazer/refazer e sorteio.
- Tudo vem de `content/art/catalogo/`; metas e como incluir peças em `docs/GUIA-ARTE.md`.
- Testes: `python3 tools/arte/test_catalogar.py` e `test_recortar_folha.py` (precisam de numpy, scipy, Pillow, opencv).
- Feito em 26/12/2026: 34 folhas da fila do Gemini (roupas, armaduras, armas na mão, itens, monstros, NPCs, cenas, cidades, mapas), página `content/art/biblioteca/` e sons por código. Contagem em `docs/GUIA-ARTE.md`.
- Feito em 26/12/2026: criador, imagens, mapas e sons dentro do jogo (`npm run jogo`, detalhes em `web/README.md`) e rota de combate na API, sem a qual a partida parava na primeira luta.
- Feito em 26/12/2026: 16 cenas da campanha com os personagens desenhados no lugar (`fila/6-palcos.txt`), herói e inimigos encaixados por perspectiva, luz e sombra; troca de roupa e 4 armaduras entregues na partida (`web/README.md`).
- Teste em 26/12/2026: arte 2D animada com esqueleto no Blender (`tools/arte/blender/`, vídeo `content/art/animacoes/teste-luta-grakk.mp4`). Um esqueleto serve para as roupas do corpo humano (3 testadas).
- Feito em 26/12/2026: animação ao vivo no jogo (`content/art/animacoes/`): respiração, golpe, magia, dano, defesa, desvio, cura, fuga, queda e vitória. O herói se ajusta sozinho às 7 espécies; os 4 inimigos da Mina têm esqueleto. Demonstração: `luta-no-jogo.mp4`; para experimentar, `/animacoes/` na porta 8791.
- Ajuste em 26/12/2026: golpes do herói refeitos (braço, escudo, arco, fuga) e herói virado para o inimigo na luta.
- Falta: ouvir e ajustar os sons; publicar `web/` com a arte.

## Estado atual
- Motor em TypeScript pronto e testado (`npm install && npm test` → 18 testes; `npm run jogar` joga no terminal).
- Campanha grátis de exemplo: `content/campaigns/a-mina-silenciosa.json`.
- Provedores de IA: OpenRouter (teste grátis), Gemini, Claude e simulado (`packages/engine/src/mestre/providers.ts`).

## Teste de estilo: imagens geradas (20/12/2026)
- 12 imagens (estilos A, B, C, E × retrato/cena/criatura) em `content/art/teste-estilo/`, 1 tentativa cada.
  O Gemini entrega JPEG (retrato 1728×2304, cenas 2688×1512), então os arquivos são `.jpg` (ex.: `estilo-A-retrato.jpg`).
- Página de comparação: `content/art/teste-estilo/comparacao.html` (abrir direto no navegador). Tem notas 1–5 pelos
  5 critérios da ficha, botão "Escolher este" (salvos no localStorage), modo "tamanho de celular" e modo "com narração".
- As imagens (~40 MB) **não foram commitadas**: decidir se vão para o git, para o Git LFS ou ficam só locais.
- Teste de consistência (critério 2: gerar o retrato 2 vezes) **ainda não foi feito**.

## Estado do backend (20/12/2026)
- Backend local pronto e testado com memória: `packages/backend` (30 testes com `npm test`, tipos com `npx tsc --noEmit`).
- API HTTP local: `npm run servidor` (porta 8787, só 127.0.0.1). Contrato em `docs/BACKEND.md`.
- Esquema Postgres em `supabase/migrations/0001_init.sql`: **não executados** (sem Postgres).
- Backlog e donos por tarefa: `docs/TAREFAS.md`. Bloqueios que pedem o seu "sim": projeto Supabase na nuvem, Docker/Postgres para validar o SQL, push.

## Estilo escolhido: A (pintura digital de fantasia sombria), decidido em 20/12/2026
- Próximo passo: fixar o guia de arte com o bloco de estilo A, a lista de imagens da campanha 1 e as pastas.
- Pendência: o teste de consistência do estilo A (gerar o retrato 2 vezes) ainda não foi feito. A ficha aponta que
  esse estilo é o mais difícil de manter igual entre imagens, então vale fazer antes de travar o guia.

## Próxima tarefa (antiga): usuário escolhe o estilo
Depois da escolha: fixar o guia de arte, a lista de imagens da campanha 1 e a organização das pastas (ver o fim da ficha).

## Depois
- Testar o Mestre com um modelo grátis do OpenRouter (pedir ao usuário que coloque a chave numa variável de ambiente, nunca no chat).
- Fase 1 do roadmap: app Expo jogável offline.

## Vida e proporção no jogo inteiro (feito em 26/12/2026)
- Todo monstro (107) e NPC (54) tem altura em metros, esqueleto e tipo de corpo em `animacoes/figuras.json`; a câmera recua quando o bicho é grande.
- Fora da luta: gestos sorteados, piscar e respiração. Texto com travessão faz o NPC da cena falar; escolher uma ação faz o herói falar.
- 44 fundos vivos (`cenario.js` + `cenarios.json`): fogo, luz, poeira, neve, chuva e gente pintada que se mexe. Taverna com três fregueses (`tools/arte/bebados.py`).
- Vídeos: `animacoes/vida-cenarios.mp4`, `vida-monstros.mp4`, `vida-alturas-conversas.mp4` (com som).
- Limites: desenho de frente não vira de lado; a corda do arco não estica; letras da roupa ficam espelhadas na luta; franja de cor em `tigre-dente-sabre`, `dragao-esqueleto`, `elemental-ar`; o texto da taverna diz "ninguém ri" e um freguês ri.
- Acesso por fora (só aparelhos do Tailscale), com `npm run jogo` rodando: `HOST=$(tailscale ip -4) python3 web/dev-proxy.py`, porta 8788; provador em `/arte/animacoes/`.
- Correção no mesmo dia: boca desenhada trocada por balão e ruído; punho fechado na arma; sopro só no ataque de sopro; pés no chão livre de cada fundo (`palcos.json`). Regras no fim de `docs/GUIA-ARTE.md`.
- Sopro nas regras: `sopro: { tipo, dano, cd }` no inimigo da campanha. Ele enche o peito numa rodada (aviso) e sopra na seguinte; Acrobacia contra `cd` corta o dano pela metade; depois recarrega com 5 ou 6 no d6. A campanha da Mina não tem inimigo que sopra.
- Entrada e saída: ao trocar de cena, as figuras dão uns passos e somem, o fundo derrete no novo e quem chega entra andando. Quem cai some em 0,8 s.
- Acervo de regras pronto (GDD 5.4): monstros, armas, escudos, armaduras e poções têm ficha com o mesmo id da arte. A Mina ainda usa só 4 monstros e 7 itens; as poções novas não aparecem nela. Itens sem uso em combate (gemas, chaves...) são só desenho.
- Armas elementais são livres no guarda-roupa: dá para trocar entre cenas conforme a fraqueza do inimigo. Se ficar fácil demais, exigir o item, como nas armaduras.

## Mina completa e APK de teste (feito em 26/12/2026)
- A Mina Silenciosa: 47 cenas e 7 finais (eram 16 e 4). Ids antigos mantidos, partidas salvas continuam abrindo.
- `npm run apk` gera `dist/mestre-rpg-teste.apk` (fora do git; 29,5 MB, com as imagens recomprimidas em qualidade 75 só na cópia do APK; `QUALIDADE=90` melhora e aumenta). As rotas do servidor (`packages/backend/src/rotas.ts`) rodam dentro do WebView por `web/local.ts`; partida em `localStorage`. Todas as classes e raças abertas só nessa versão.
- Assinatura: ver `cofre-claude/mestre-rpg-teste.jks` e `.senha`. Sem essa chave o Android recusa atualizar por cima.
- Testado no Android 14 simulado (WebView 113). Falta: aparelho real, som ouvido por gente, Mestre de IA de verdade (ainda simulado).
- Limite: no APK quem joga controla os próprios dados. A versão da loja precisa do servidor para compra e IA.

## Tela, dado, turnos e nível (feito em 27/12/2026)
- Baseado na jogabilidade estudada em `docs/REFERENCIA-JOGABILIDADE.md` (só mecânicas), itens 1, 2, 3 e 5 da proposta, sem limite de jogadas.
- Tela cheia em `web/`: herói em cima, cena, texto com sugestões e campo livre fixo. Deitado, vira duas colunas.
- Dado: o resultado já vem do motor (`dado` no evento); o toque só revela. No menu dá para deixar rolando sozinho.
- Habilidade nova: uma entrada em `rules/fantasia-habilidades.ts`. Lugar da cena: `lugares` em `content/art/campanhas/`.
- Partida antiga continua abrindo, até no meio de uma luta (testado em `turnos.test.ts`).
- Falta: reequilibrar os monstros que não estão na Mina (GDD 5.4), companheiro e mural de missões (não aprovados ainda).

## Mestre com IA grátis (27/12/2026)
- Decisão do usuário: modelos grátis do OpenRouter. `npm run jogo-ia` abre o jogo em http://127.0.0.1:8788. Chave: ver `cofre-claude/openrouter.txt` (limite de gasto da chave: US$ 0).
- `OpenRouterProvider` é uma fila (`MODELOS_GRATIS`): modelo ocupado passa a vez; em até 20 s sem resposta, entra o Mestre local.
- Medido com ações a cada 20 s: 13 de 16 respondidas pela IA, a maioria em 2 a 7 s. No teste de tela, logo antes, 0 de 2. Varia com a lotação.
- Limite da conta: 1.000 pedidos grátis por dia, **somando todos os jogadores**. Serve para teste, não para lançamento.
- Alguns modelos grátis guardam os textos: avisar o jogador antes de abrir para outras pessoas.
- O APK continua sem IA: precisa de servidor na internet (`docs/HOSPEDAGEM.md`), porque a chave não pode ir no aplicativo.
- Alternativa paga pesquisada: Claude Haiku 5.5 ou GPT-6 Luna, US$ 0,10/0,50 por milhão de tokens (preço lido em 27/12/2026). Os termos do Gemini vetam apps que menores de 18 provavelmente acessem.
- IA no próprio PC testada e reprovada na coerência; ligação pronta e desligada: `docs/IA-LOCAL.md`.
