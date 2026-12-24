# Guia de arte

Status: **estilo 2 (graphic novel) escolhido pelo usuário** em 24/12/2026, substituindo o estilo A (pintura sombria).
Motivo: o herói é montado em camadas (corpo + peças trocáveis), e o traço forte com sombra dura encaixa as camadas sem parecer recortado.
Exemplos: `content/art/estilos-camadas/` (2-graphic-novel.jpg e 4-graphic-novel-corpo-inteiro.png).

## Bloco de estilo (colar em todo pedido de imagem)
> Style: modern graphic novel illustration, bold clean black ink outlines, flat colors with hard cel-shaded block shadows, one strong rim light, limited palette, very readable at small size. No text, no letters, no watermark.

## Personagem em camadas (boneco de papel)
O herói não é uma imagem só: é um corpo base com peças empilhadas. Cada peça é desenhada para cada tipo de corpo.

**Tipos de corpo (protótipo):** magro, médio, forte, gordo. Depois: mais raças (anão, elfo, halfling, meio-orc...) e masculino/feminino, cada um com seus tipos de corpo.

**Ordem das camadas (de trás para frente):** capa (atrás) → corpo → roupa/armadura → botas → luvas → cabelo → elmo → arma.
No protótipo existem só: corpo → armadura → cabelo.

**Como gerar uma peça nova (fluxo testado):**
1. A folha de manequins (`content/art/prototipo-camadas/fonte/00-manequins.webp`) tem os 4 corpos carecas, de roupa de baixo, na mesma pose, sobre cinza liso #C8C8C8.
2. Mandar essa folha como referência para o Nano Banana 3 (edição de imagem) e pedir: "Edit this exact image. Add/Dress all four women in the SAME ... fitted to each body type. Keep EVERYTHING else pixel-identical ...". Uma imagem gera a peça nos 4 corpos de uma vez.
3. Salvar a folha em `fonte/` como `<tipo>-<nome>.webp` (sem perda). Ex.: `cabelo-trancas.webp`, `armadura-couro.webp`.
4. Rodar `python3 tools/arte/extrair_camadas.py content/art/prototipo-camadas/fonte content/art/prototipo-camadas/camadas`.
   O script compara com os manequins, recorta só o que mudou, tira o halo cinza, corta por corpo e grava WebP com fundo transparente + `camadas.json` (posições).
5. Abrir `content/art/prototipo-camadas/index.html` (servido por HTTP) e conferir.

**Cor por código:** o app pinta cabelo (e depois olhos, pele, tecidos) mantendo luz e sombra. Funciona bem em peças claras/médias; cabelo preto não clareia.
Regra para peças pintáveis: gerar em tom **claro e neutro** (cinza claro ou loiro claro) e deixar o app colorir.

**Custo observado:** cada folha (4 corpos) = 1 imagem do Nano Banana 3 (2 créditos no Pollo / ~US$ 0,02–0,03).

## Formatos
| Uso | Formato | Observação |
|---|---|---|
| Herói (camadas) | folha 16:9 com 4 corpos, 2K | vira 4 colunas de 680×1530 |
| Retrato de NPC | 3:4 vertical | busto, fundo liso escuro |
| Cenas e finais | 16:9 horizontal | |
| Inimigos | 1:1 | ícone de combate (confirmar) |
| Capa | 3:4 vertical | |

## Sempre
- Sem texto, sem letras, sem marca d'água.
- Mesma pose de manequim em todas as peças do herói.

## Pendências
1. Fazer o manequim masculino e as outras raças.
2. Separar mais as peças (peito, pernas, botas, luvas) em vez de roupa inteira.
3. Gerar cabelos em tom claro para a cor por código funcionar em todos.
4. Rever `content/art/manifesto.json` (21 imagens) com o estilo novo.
