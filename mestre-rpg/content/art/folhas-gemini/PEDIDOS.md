# Pedidos prontos para o Gemini

Como usar: abrir uma conversa nova, anexar a imagem indicada, colar o pedido, baixar em **tamanho original** (não tirar print) e entregar o arquivo sem editar.
Testados em 24/12/2026: os dois pedidos funcionaram na 1ª tentativa (Gemini Pro). Saída: JPEG 2688×1512, em `recebidas/` (`base-4-corpos.jpg`, `base-8-cabecas.jpg`).

## Padrão (decidido em 24/12/2026): bases SEM rosto
Usar sempre `base-4-corpos-sem-rosto.png` (pedido 1b) e `base-8-cabecas-sem-rosto.png` (pedido 2b).
O rosto é desenhado pelo app (`rosto.js`); se a base tiver rosto, o Gemini o redesenha e isso suja o recorte.
Para criar uma base sem rosto: `python3 tools/arte/apagar_rosto.py <corpos|cabecas> entrada.png saida.png`.
Os pedidos 1 e 2 (com rosto) ficam só como histórico.

## 1b. Quatro armaduras sobre rosto em branco (anexar `base-4-corpos-sem-rosto.png`) — padrão
> Edit this exact image. It shows the same faceless bald mannequin four times. The faces are intentionally BLANK: do NOT draw eyes, eyebrows, nose, mouth or any facial feature; the face area must stay plain flat skin exactly as it is. Dress each one in a DIFFERENT full outfit, fitted to the body: 1) ranger: green hooded leather with cloth trousers and tall boots; 2) mage: long dark blue robe with silver trim and belt pouches; 3) rogue: black light leather with straps and gloves; 4) cleric: chainmail with a white and gold tabard. Keep EVERYTHING else pixel-identical: same poses, same positions, same size, same bald blank heads, same ears, same flat light grey background. No hair, no helmets, no hoods over the head, no weapons, no capes, no shadows on the floor. Hands stay in place. Style: modern graphic novel illustration, bold clean black ink outlines, flat colors, hard cel shading. Widescreen 16:9, highest resolution, sharp crisp lines. No text, no watermark.

Teste de 24/12/2026 (1 tentativa cada, `tools/arte/comparar_recorte.py corpos`): área do rosto marcada como "mudou" = 8,5% com rosto, 0,0% sem rosto. Visual: `recebidas/comparacao-recorte-armaduras.png`.
Nos dois casos mãos e pés aparecem na diferença (o Gemini redesenha dedos): o recorte final precisa descartar pele.

## 1. Quatro armaduras numa imagem (anexar `base-4-corpos.png`)
> Edit this exact image. It shows the same mannequin four times. Dress each one in a DIFFERENT full outfit, fitted to the body: 1) ranger: green hooded leather with cloth trousers and tall boots; 2) mage: long dark blue robe with silver trim and belt pouches; 3) rogue: black light leather with straps and gloves; 4) cleric: chainmail with a white and gold tabard. Keep EVERYTHING else pixel-identical: same poses, same positions, same size, same bald heads, same faces, same flat light grey background. No hair, no helmets, no weapons, no capes, no shadows on the floor. Hands stay in place. Style: modern graphic novel illustration, bold clean black ink outlines, flat colors, hard cel shading. Widescreen 16:9, highest resolution, sharp crisp lines. No text, no watermark.

Trocar só a lista numerada para gerar as próximas quatro.

## 2. Oito cabelos numa imagem (anexar `base-8-cabecas.png`)
> Edit this exact image. It shows the same bald character eight times (2 rows of 4). Give each one a DIFFERENT hairstyle: 1) long straight; 2) short curly; 3) high ponytail; 4) shaved sides with top knot; 5) big afro; 6) messy medium length; 7) dreadlocks; 8) short slicked back. ALL hair is the same light silver grey color with visible strands and clear black outlines, so it can be recolored later. Hair stays inside its own cell. Keep EVERYTHING else pixel-identical: same faces, same positions, same size, same clothes, same flat light grey background. Style: modern graphic novel illustration, bold clean black ink outlines, hard cel shading. Widescreen 16:9, highest resolution, sharp crisp lines. No text, no watermark.

## Conferir antes de aceitar
- Ninguém mudou de lugar ou de tamanho; fundo continua cinza liso.
- Traço nítido com zoom; arquivo com pelo menos 2000 pixels de largura.
- Cada figura tem uma peça diferente e nada encosta na vizinha.

## 2b. Oito cabelos sobre rosto em branco (anexar `base-8-cabecas-sem-rosto.png`) — padrão
Base feita com `tools/arte/apagar_rosto.py` (apaga sobrancelhas, olhos, nariz e boca; mantém orelhas e contorno).
> Edit this exact image. It shows the same faceless bald character eight times (2 rows of 4). The faces are intentionally BLANK: do NOT draw eyes, eyebrows, nose, mouth or any facial feature; the face area must stay plain flat skin exactly as it is. Give each one a DIFFERENT hairstyle: 1) long straight; 2) short curly; 3) high ponytail; 4) shaved sides with top knot; 5) big afro; 6) messy medium length; 7) dreadlocks; 8) short slicked back. ALL hair is the same light silver grey color with visible strands and clear black outlines, so it can be recolored later. Hair stays inside its own cell and does not touch the image edges. Keep EVERYTHING else pixel-identical: same blank faces, same ears, same positions, same size, same clothes, same flat light grey background. Style: modern graphic novel illustration, bold clean black ink outlines, hard cel shading. Widescreen 16:9, highest resolution, sharp crisp lines. No text, no watermark.

Teste de 24/12/2026 (1 tentativa cada, medido com `tools/arte/comparar_recorte.py`, limiar 45):
| Base | Saída | Área olhos→boca marcada como "mudou" |
|---|---|---|
| com rosto | 2688×1512 | 6,9% (o Gemini redesenha olhos, boca e sobrancelhas: vira sujeira no cabelo) |
| sem rosto | 2620×1472 | 3,6% (o que sobra é franja de verdade e linha de contorno deslocada) |
Visual: `recebidas/comparacao-recorte-cabelos.png` (em cima com rosto, embaixo sem rosto).
Nos dois casos o cinza-claro do afro some na diferença por ficar parecido com o fundo: o recorte final precisa tratar isso.
