# Teste de estilo de arte

Objetivo: gerar **os mesmos 3 temas em 4 estilos** no Gemini, comparar lado a lado e escolher um.
Depois da escolha, o bloco de estilo vencedor vira o **guia de arte fixo** do jogo (colado em todo pedido de imagem, para tudo ficar com a mesma cara).

## Como usar
Para cada estilo, cole no Gemini: **bloco de ESTILO + um TEMA**. São 3 imagens por estilo, 12 no total.
Peça uma imagem por mensagem (fica mais fiel). Se uma sair ruim, gere de novo antes de julgar o estilo.

Nome dos arquivos ao salvar: `estilo-A-retrato.png`, `estilo-A-cena.png`, `estilo-A-criatura.png` etc.

---

## Os 3 temas (iguais para todos os estilos)

**TEMA 1: RETRATO** (formato vertical 3:4)
> Retrato de busto de uma anã guerreira, de frente, levemente virada para a esquerda. Cabelo ruivo trançado, cicatriz na bochecha, armadura de placas gasta, olhar determinado. Fundo liso e escuro, sem cenário. Sem texto, sem marca d'água.

**TEMA 2: CENA** (formato horizontal 16:9)
> Interior de uma taverna rústica de vila de montanha à noite, quase vazia. Lareira acesa, mesas de madeira, canecas. Atrás do balcão, uma mulher de meia-idade, durona e preocupada, com um pano nas mãos, olhando para o observador. Clima tenso e silencioso. Sem texto, sem marca d'água.

**TEMA 3: CRIATURA** (formato horizontal 16:9)
> Caverna enorme com colunas de pedra entalhadas por anões antigos. No centro, um cristal gigante brilhando em azul. Atrás dele, uma centopeia gigante e ameaçadora ergue a cabeça, com mandíbulas enormes. Um jovem mineiro ajoelhado diante do cristal, em transe. Sem texto, sem marca d'água.

---

## Os 4 estilos

### Estilo A: Pintura digital de fantasia sombria
> ESTILO: pintura digital de fantasia sombria, como uma capa de livro de RPG. Pinceladas visíveis, iluminação dramática de contraluz, paleta escura e terrosa com pontos de cor quente e fria, alto nível de detalhe, atmosfera épica e realista.

- 👍 Parece "premium", é o que o público de RPG espera, e a IA faz isso muito bem.
- 👎 Muito comum (vários concorrentes seguem essa linha), difícil manter o mesmo herói igual em várias imagens, e o detalhe se perde em tela pequena.

### Estilo B: Tinta e aquarela de livro de histórias
> ESTILO: ilustração em tinta nanquim com aquarela, como um livro de contos de fantasia clássico. Traço de pena solto e expressivo, aguadas de cor suaves, manchas e textura de papel envelhecido nas bordas, paleta sépia com acentos de cor, sensação artesanal.

- 👍 Combina com um jogo de TEXTO (parece as ilustrações de um livro), é diferente dos concorrentes e casa com uma interface de pergaminho.
- 👎 É menos "videogame", e as cenas de combate perdem impacto.

### Estilo C: Gravura em preto e branco com uma cor de destaque
> ESTILO: gravura em metal / xilogravura em preto e branco, com hachuras finas e alto contraste, no espírito das gravuras medievais e dos livros antigos. Apenas UMA cor de destaque (azul brilhante para magia; vermelho para perigo). Composição teatral.

- 👍 Visual único e marcante, fácil de manter consistente, e combina demais com texto. A cor de destaque vira identidade (azul = magia).
- 👎 Pode parecer sério ou austero demais para o público geral.

### Estilo E: Graphic novel com cel-shading (⭐ recomendado)
> ESTILO: ilustração de graphic novel moderna, traço de contorno forte e limpo, cores chapadas com sombras em blocos (cel-shading), iluminação marcante com uma cor dominante por cena, poucos detalhes no fundo, leitura clara mesmo em tamanho pequeno.

- 👍 Fica legível na tela do celular, é **o mais fácil de manter consistente** (o mesmo herói reconhecível em várias imagens) e **funciona para retratos montados por peças** (cabelo, armadura e cor como camadas). Também serve para o paranormal depois, só trocando a paleta.
- 👎 Menos "pintura de luxo" que o A.

> Também dá para testar: **pixel art 16-bit** (nostálgico, mas a IA costuma errar os pixels e exige retoque) ou **anime** (público grande no Brasil, mas divide opiniões).

---

## Como julgar (nota de 1 a 5 em cada)
1. **Fica bonito pequeno?** Veja as imagens no celular, do tamanho de um cabeçalho.
2. **Saiu consistente?** Gere o retrato 2 vezes: parece a mesma "família" de arte?
3. **Combina com texto?** Imagine a imagem em cima de um parágrafo de narração.
4. **Serve para outros temas?** Imagine a mesma pegada num jogo paranormal.
5. **Você gosta?** (Este é o critério que desempata.)

## Depois da escolha
- Fixo o **guia de arte**: bloco de estilo final, paleta, enquadramentos (retrato 3:4, cena 16:9, ícone 1:1) e o que nunca pode aparecer.
- Lista de imagens da campanha 1: capa, ~8 cenas, 4 inimigos, 4 NPCs e 4 finais.
- Retratos de herói por peças: base por raça × classe, com variações de cabelo e cor.
- Pastas: `content/art/<campanha>/{capa,cenas,npcs,inimigos,finais}` e `content/art/herois/<raca>/<classe>`.
