# Pedidos prontos para o Gemini

Como usar: abrir uma conversa nova, anexar a imagem indicada, colar o pedido, baixar em **tamanho original** (não tirar print) e entregar o arquivo sem editar.
Testados em 24/12/2026: os dois pedidos funcionaram na 1ª tentativa (Gemini Pro). Saída: JPEG 2688×1512, em `recebidas/` (`base-4-corpos.jpg`, `base-8-cabecas.jpg`).

## Padrão atualizado (24/12/2026, noite): bases sem rosto E com fundo verde
Usar `base-4-corpos-sem-rosto-verde.png` e `base-8-cabecas-sem-rosto-verde.png`.
Motivo: com fundo cinza, cabelo prateado, acabamento prateado e cota de malha ficam da cor do fundo e somem no recorte.
Nos pedidos 1b/2b, trocar "same flat light grey background" por "on a flat green screen background ... same flat pure green
background with no gradient and no green reflections on the figures" (texto exato: pedidos 1c e 2c no fim deste arquivo).
Se uma peça precisar ser verde viva, gerar com outra cor de fundo: `python3 tools/arte/trocar_fundo.py base.png saida.png "#FF00FF"`.
Observado: com fundo verde o patrulheiro saiu mais marrom que verde.

Recorte: `python3 tools/arte/recortar_folha.py corpos|cabecas <base-verde.png> <folha.jpg> content/art/camadas-gemini/<pasta> --nomes ...`
(gera `<nome>.webp` no quadro 680×1530 do corpo médio, `<nome>-grande.webp` para cabelos, `recorte.json` e `previa.png`).
Testes: `python3 tools/arte/test_recortar_folha.py`.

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

## 1c. Armaduras, fundo verde (anexar `base-4-corpos-sem-rosto-verde.png`) — padrão atual
> Edit this exact image. It shows the same faceless bald mannequin four times on a flat green screen background. The faces are intentionally BLANK: do NOT draw eyes, eyebrows, nose, mouth or any facial feature; the face area must stay plain flat skin exactly as it is. Dress each one in a DIFFERENT full outfit, fitted to the body: 1) ranger: green hooded leather with cloth trousers and tall boots; 2) mage: long dark blue robe with silver trim and belt pouches; 3) rogue: black light leather with straps and gloves; 4) cleric: chainmail with a white and gold tabard. Keep EVERYTHING else pixel-identical: same poses, same positions, same size, same bald blank heads, same ears, same flat pure green background with no gradient and no green reflections on the figures. No hair, no helmets, no hoods over the head, no weapons, no capes, no shadows on the floor. Hands stay in place. Style: modern graphic novel illustration, bold clean black ink outlines, flat colors, hard cel shading. Widescreen 16:9, highest resolution, sharp crisp lines. No text, no watermark.

## 2c. Cabelos, fundo verde (anexar `base-8-cabecas-sem-rosto-verde.png`) — padrão atual
> Edit this exact image. It shows the same faceless bald character eight times (2 rows of 4) on a flat green screen background. The faces are intentionally BLANK: do NOT draw eyes, eyebrows, nose, mouth or any facial feature; the face area must stay plain flat skin exactly as it is. Give each one a DIFFERENT hairstyle: 1) long straight; 2) short curly; 3) high ponytail; 4) shaved sides with top knot; 5) big afro; 6) messy medium length; 7) dreadlocks; 8) short slicked back. ALL hair is the same light silver grey color with visible strands and clear black outlines, so it can be recolored later. Hair stays inside its own cell and does not touch the image edges. Keep EVERYTHING else pixel-identical: same blank faces, same ears, same positions, same size, same clothes, same flat pure green background with no gradient and no green reflections on the hair or skin. Style: modern graphic novel illustration, bold clean black ink outlines, hard cel shading. Widescreen 16:9, highest resolution, sharp crisp lines. No text, no watermark.

Resultado (1 tentativa cada): 8 cabelos e 4 roupas. O primeiro recorte do clérigo saiu incompleto (malha e dourado confundidos com regata e pele); corrigido em 25/12/2026: com fundo verde, a roupa é tudo o que não é fundo nem pele.

## Lote 2 (25/12/2026): pedidos usados, 1 tentativa cada
Recorte: `python3 tools/arte/recortar_folha.py especies|cabecas|corpos ...` e `python3 tools/arte/corpos_verde.py` (corpos novos).

### 3. Traços de espécie (anexar `base-8-cabecas-sem-rosto-verde.png`) → `recebidas/especies-01.jpg`
Edit this exact image. It shows the same faceless bald character eight times (2 rows of 4) on a flat green screen background. The faces are intentionally BLANK: do NOT draw eyes, eyebrows, nose or mouth. Give each one a DIFFERENT fantasy species trait: 1) elf: long elegant pointed ears pointing outward and up, replacing the human ears; 2) halfling: small slightly pointed ears replacing the human ears; 3) half-orc: thick wide pointed ears with a small notch, replacing the human ears; 4) tiefling: large ram horns curling around the sides of the head; 5) tiefling: tall slender horns rising from the forehead and curving backwards and up; 6) tiefling: two short stubby horns on the forehead; 7) dragonborn: the WHOLE head replaced by a front view dragon head with scales, short snout with closed mouth and nostrils, and horns swept back, same head size and position, same peach skin color for all the scales, with the two eye areas left as smooth blank skin; 8) dragonborn: the same kind of dragon head but with a spiky frill on both sides instead of horns, same peach skin color, blank eye areas. All ears have the same peach skin color as the face. All horns are neutral light grey bone with clear black outlines so they can be recolored later. No hair. Everything stays inside its own cell and does not touch the image edges. Keep EVERYTHING else pixel-identical: same positions, same size, same neck, same clothes, same flat pure green background with no gradient and no green reflections. Style: modern graphic novel illustration, bold clean black ink outlines, hard cel shading. Widescreen 16:9, highest resolution, sharp crisp lines. No text, no watermark.

### 4. Cabelos, segunda folha (mesma base) → `recebidas/cabelos-02.jpg`
Edit this exact image. It shows the same faceless bald character eight times (2 rows of 4) on a flat green screen background. The faces are intentionally BLANK: do NOT draw eyes, eyebrows, nose, mouth or any facial feature; the face area must stay plain flat skin exactly as it is. Give each one a DIFFERENT hairstyle: 1) long wavy hair parted in the middle falling over the shoulders; 2) mohawk with shaved sides; 3) two thick braids falling in front of the shoulders; 4) chin-length bob with straight bangs; 5) buzz cut, very short; 6) long hair with a half-up braided crown, elven style; 7) wild spiky short hair; 8) low bun with loose strands framing the face. ALL hair is the same light silver grey color with visible strands and clear black outlines, so it can be recolored later. Hair stays inside its own cell and does not touch the image edges. Keep EVERYTHING else pixel-identical: same blank faces, same ears, same positions, same size, same clothes, same flat pure green background with no gradient and no green reflections on the hair or skin. Style: modern graphic novel illustration, bold clean black ink outlines, hard cel shading. Widescreen 16:9, highest resolution, sharp crisp lines. No text, no watermark.

### 5. Roupas, segunda folha (anexar `base-4-corpos-sem-rosto-verde.png`) → `recebidas/roupas-02.jpg`
Edit this exact image. It shows the same faceless bald mannequin four times on a flat green screen background. The faces are intentionally BLANK: do NOT draw eyes, eyebrows, nose, mouth or any facial feature; the face area must stay plain flat skin exactly as it is. Dress each one in a DIFFERENT full outfit with long sleeves, long trousers and boots, fitted to the body: 1) fighter: practical steel breastplate over a red padded gambeson, leather belt, steel knee guards and brown boots; 2) paladin: polished white and gold full plate armor with a blue cloth tabard; 3) warlock: dark purple and black asymmetrical long coat with occult silver symbols, belts and dark boots; 4) bard: elegant burgundy doublet with gold buttons, puffed sleeves, cream shirt collar, dark trousers and tall boots. Keep EVERYTHING else pixel-identical: same poses, same positions, same size, same bald blank heads, same ears, same flat pure green background with no gradient and no green reflections on the figures. No hair, no helmets, no hoods over the head, no weapons, no capes, no instruments, no shadows on the floor. Hands stay bare and in place. Style: modern graphic novel illustration, bold clean black ink outlines, flat colors, hard cel shading. Widescreen 16:9, highest resolution, sharp crisp lines. No text, no watermark.

### 6. Corpos masculinos (anexar `base-4-tipos-sem-rosto-verde.png`) → `recebidas/corpos-masculinos-01.jpg`
Edit this exact image. It shows four faceless bald adult mannequins for an RPG character creator (thin, average, muscular, heavy) on a flat green screen background. Turn each one into the ADULT MALE version of the same body type: broader shoulders, flat male chest, straighter waist, narrower hips, slightly thicker neck, arms and hands. Clothing on all four: the same plain grey tank top covering the whole torso down to the hips, and the same plain grey knee-free shorts. Keep the same poses, same feet positions, same height, same head top and chin height, same head size and shape, same ears, arms hanging slightly away from the body with a clear green gap between arms and torso, and a clear gap between the legs. The faces are intentionally BLANK: do NOT draw eyes, eyebrows, nose, mouth or any facial feature, no hair, no beard. Same flat peach skin color, same flat pure green background with no gradient and no green reflections, no shadows on the floor. Style: modern graphic novel illustration, bold clean black ink outlines, flat colors, hard cel shading. Widescreen 16:9, highest resolution, sharp crisp lines. No text, no watermark.

## Lote 3: 32 cabelos e 16 roupas
Mesmo texto dos pedidos 4 (cabelos) e 5 (roupas) acima, trocando só a lista numerada.

- **cabelos-03**: 1) long straight hair with straight bangs; 2) short undercut slicked back; 3) single thick braid over one shoulder; 4) chin-length curly bob; 5) samurai topknot; 6) shoulder-length straight hair tucked behind the ears; 7) cornrows close to the scalp; 8) two high pigtails.
- **cabelos-04**: 1) very long loose curly hair; 2) bowl cut; 3) short messy pixie cut; 4) long hair swept to one side; 5) high ponytail of many thin braids; 6) short hair with side part; 7) monk tonsure, hair ring around a bald crown; 8) two round buns on top.
- **cabelos-05**: 1) long wild viking hair with small braids at the temples; 2) wavy lob to the shoulders; 3) short tight coils; 4) long low ponytail in front of one shoulder; 5) braided crown around the head; 6) faux hawk with textured sides; 7) long straight hair with a widow's peak, slicked back; 8) short choppy bob with side bangs.
- **cabelos-06**: 1) receding short hair of an older man; 2) long dreadlocks tied up in a bun; 3) half shaved head, long hair on the other side; 4) big voluminous waves; 5) short curly top with faded sides; 6) long hair with two thin front braids; 7) mullet; 8) elegant high bun with a braid around it.
- **roupas-03**: 1) fighter: steel chainmail under a blue surcoat, leather belt, steel greaves; 2) rogue: brown leather jacket with crossed straps and pouches, dark trousers, soft boots; 3) wizard: long emerald robe with gold trim and a wide sash, the robe reaching the ankles; 4) cleric: white and gold vestments over light mail, with a sun symbol on the chest.
- **roupas-04**: 1) warlock: tattered black robe with dark red lining, bone charms and rope belts; 2) paladin: dark steel full plate armor with a red tabard; 3) ranger: grey and brown leather armor with a fur collar and bracers; 4) bard: teal and yellow traveling coat with brass buttons, light trousers and tall boots.
- **roupas-05**: 1) fighter: bronze lamellar armor over dark red cloth, bronze shin guards; 2) rogue: dark grey and purple fitted suit with cloth wraps on forearms and shins and a purple sash; 3) wizard: burgundy scholar long coat with a sash covered in golden runes, dark trousers; 4) cleric: simple grey and cream monk habit with a rope belt and a golden sun medallion, the habit reaching the ankles.
- **roupas-06**: 1) warlock: crimson and black high-collar long coat with flame patterns, black trousers; 2) paladin: silver half plate armor over a cream and navy tunic, with a winged emblem on the chest; 3) ranger: tan hunter tunic with leather bracers, leaf-shaped leather shoulder pads and brown trousers; 4) bard: black and white harlequin diamond-pattern noble doublet with red details and black trousers.

Resultado: 1 tentativa cada, todas aceitas. Tecido verde sobre fundo verde funciona, desde que tenha contorno preto fechado.

## Lote 4 (25/12/2026): roupas típicas por raça

Mesma base e mesmo texto das folhas de roupa, com "full outfit of ... culture, with long sleeves, long trousers and boots, fitted to the body". Um arquivo por raça, `roupas-raca-<raça>.jpg`:

- **humano** (medieval kingdoms): village farmer; town merchant; noble; sailor.
- **anao** (angular geometric knotwork and runes): blacksmith; mountain guard; miner; clan elder.
- **elfo** (flowing organic lines and leaf motifs): forest scout; court noble; elven guard; moon priest.
- **halfling** (cozy rural): gardener; innkeeper; festival clothes; burglar.
- **draconato** (scale textures and dragon motifs, no horns, no tail): clan warrior; flame priest; desert nomad; royal envoy.
- **tiefling** (mysterious gothic, no horns, no tail): street performer; infernal noble; fortune teller; hellguard.
- **meio-orc** (rugged tribal): tribal warrior; shaman; mercenary; hunter.

Resultado: todas aceitas na primeira imagem gerada. No humano, o primeiro envio não saiu (o clique abriu o editor do Gemini) e foi repetido.

No catálogo, `racas` marca o estilo da raça, mas qualquer personagem pode vestir; `especies` é que restringe o uso.

## Fila de folhas (26/12/2026)

Os 34 pedidos em grade (várias peças por imagem) estão em `fila/*.txt`; `python3 tools/arte/fila.py estado` mostra o que já foi feito e `fila.py pedido <folha>` remonta o texto exato enviado ao Gemini. A harpia de `monstros-04` foi descartada e refeita em `monstros-06`.
