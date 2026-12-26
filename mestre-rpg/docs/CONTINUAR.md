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

## Criador de personagem (25/12/2026)
- `content/art/prototipo-camadas/` (servir `content/art` por HTTP: `python3 -m http.server 8791` nessa pasta): criador no estilo The Sims,
  com 7 espécies, 8 classes, 2 corpos, abas com miniaturas, arrastar no rosto e no corpo, desfazer/refazer e sorteio.
- Tudo vem de `content/art/catalogo/`; metas e como incluir peças em `docs/GUIA-ARTE.md`.
- Testes: `python3 tools/arte/test_catalogar.py` e `test_recortar_folha.py` (precisam de numpy, scipy, Pillow, opencv).
- Feito em 26/12/2026: 34 folhas da fila do Gemini (roupas, armaduras, armas na mão, itens, monstros, NPCs, cenas, cidades, mapas), página `content/art/biblioteca/` e sons por código. Contagem em `docs/GUIA-ARTE.md`.
- Feito em 26/12/2026: criador, imagens, mapas e sons dentro do jogo (`npm run jogo`, detalhes em `web/README.md`) e rota de combate na API, sem a qual a partida parava na primeira luta.
- Feito em 26/12/2026: 16 cenas da campanha com os personagens desenhados no lugar (`fila/6-palcos.txt`), herói e inimigos encaixados por perspectiva, luz e sombra; troca de roupa e 4 armaduras entregues na partida (`web/README.md`).
- Teste em 26/12/2026: arte 2D animada com esqueleto no Blender (`tools/arte/blender/`, vídeo `content/art/animacoes/teste-luta-grakk.mp4`). Um esqueleto serve para as roupas do corpo humano (3 testadas).
- Feito em 26/12/2026: animação ao vivo no jogo (`content/art/animacoes/`): respiração, golpe, magia, dano, defesa, desvio, cura, fuga, queda e vitória. O herói se ajusta sozinho às 7 espécies; os 4 inimigos da Mina têm esqueleto. Demonstração: `luta-no-jogo.mp4`; para experimentar, `/animacoes/` na porta 8791. Os outros monstros da biblioteca usam o conjunto `simples` (figura inteira) até ganharem esqueleto.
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
- Esquema Postgres e funções atômicas de cota em `supabase/migrations/0001_init.sql`: **não executados** (sem Postgres).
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

## Em andamento: dar vida ao jogo inteiro (pedido de 26/12/2026, nada disto está no código ainda)
Pedido: herói e NPC com gestos fora da luta; braços, cabeça e boca nas falas; monstros mexendo pernas, ombros e presas; gente de fundo em loop simples (bêbados conversando na taverna) ou jogo de luz; vídeos; teste fácil de abrir por fora.
Levantamento: 107 monstros (4 com esqueleto) e 54 NPCs vistos. Nos 16 palcos, Marta, Bruno, Tomé, Grakk e as pessoas de fundo estão pintados no próprio cenário.
Plano:
1. Cenário: desenhar o palco no mesmo WebGL do `animador.js`, com regiões em `animacoes/cenarios.json` (elipse, pivô, giro, fase) que deformam a imagem de leve; fogo e cristal com luz variando; poeira, faísca e estrela.
2. Falas: boca e piscar de olhos por cima do rosto, na cabeça da figura; texto com travessão faz o NPC da cena falar.
3. Gestos do herói fora da luta em `movimentos.json` (olhar, coçar a cabeça, trocar o peso, acenar), sorteados de tempos em tempos.
4. Monstros: malha única, com peso medido por dentro da silhueta (sem recorte à mão); juntas em décimos da imagem; tipos humanoide, quadrúpede, alado, serpente, tentáculos e muitas patas. Começar por esqueleto, lobo, orc e aranha.
5. Taverna: a mesa do fundo de `festa-taverna` cai no mesmo lugar em `taverna-marta`; aproveitar dois fregueses dela, sem riso (o texto diz que ninguém ri).
6. Testar no jogo, gravar vídeos, documentar.
Acesso por fora (só aparelhos do Tailscale), com `npm run jogo` rodando: `HOST=$(tailscale ip -4) python3 web/dev-proxy.py`, porta 8788; provador em `/arte/animacoes/`.
