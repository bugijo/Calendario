# Guia de arte

Status: **estilo 2 (graphic novel) escolhido pelo usuário** em 24/12/2026, substituindo o estilo A (pintura sombria).
Motivo: o herói é montado em camadas (corpo + peças trocáveis), e o traço forte com sombra dura encaixa as camadas sem parecer recortado.
Exemplos: `content/art/estilos-camadas/` (2-graphic-novel.jpg e 4-graphic-novel-corpo-inteiro.png).

## Bloco de estilo (colar em todo pedido de imagem)
> Style: modern graphic novel illustration, bold clean black ink outlines, flat colors with hard cel-shaded block shadows, one strong rim light, limited palette, very readable at small size. No text, no letters, no watermark.

## Personagem em camadas (boneco de papel)
O herói não é uma imagem só: é um corpo base com peças empilhadas. **Cada peça é desenhada uma vez, no corpo médio, e o código estica para os outros corpos** (testado com couro e placas: ficou igual ou quase igual à versão desenhada para cada corpo).

- **Corpos:** 4 desenhados (magro, médio, forte, gordo). Misturando, saem 20 tipos prontos e controles livres de peso, músculos e altura.
- **Rosto:** o corpo não tem rosto; `rosto.js` desenha sobrancelhas, olhos, nariz, boca e barba por código, com posição e tamanho livres.
- **Vozes:** `vozes.js` balbucia as sílabas do texto com 8 vozes; tom e velocidade livres.
- **Ordem das camadas (de trás para frente):** capa → corpo → roupa/armadura → botas → luvas → rosto → cabelo → elmo → arma. Hoje existem corpo, armadura, rosto e cabelo.

**Como gerar peças novas:**
1. Usar as folhas e os pedidos de `content/art/folhas-gemini/` (4 armaduras ou 8 cabelos por imagem). **Bases sem rosto e com fundo verde** (`*-sem-rosto-verde.png`). **Sempre com as bases sem rosto** (`*-sem-rosto.png`, pedidos 1b e 2b): com rosto, o Gemini redesenha olhos e boca e isso suja o recorte (medido: 8,5% e 6,9% do rosto contra 0,0% e 3,6% sem rosto). Recorte das folhas novas: `tools/arte/recortar_folha.py` (alinha a folha na base, tira pele redesenhada, contornos soltos, vãos e reflexo verde). Saída em `content/art/camadas-gemini/` no quadro do corpo médio. O protótipo `content/art/prototipo-camadas/index.html` usa essas camadas e as ajusta a qualquer corpo ao vivo. Para incluir uma peça nova: recortar e acrescentar uma linha em `ROUPAS` ou `CABELOS` no `index.html` (`cobre: true` quando a roupa só deixa ver cabeça, pescoço e mãos). Para abrir: `python3 -m http.server 8791 --bind 127.0.0.1` dentro de `content/art` e acessar `http://localhost:8791/prototipo-camadas/`.
2. As folhas antigas (mesma peça nos 4 corpos) ficam em `content/art/prototipo-camadas/fonte/` como `<tipo>-<nome>.webp`.
3. Rodar `python3 tools/arte/deformar.py content/art/prototipo-camadas/fonte content/art/prototipo-camadas/elastico` (precisa de numpy, scipy, Pillow e opencv-python-headless). Com `--comparar x.png` gera a comparação entre desenhado e esticado.
4. Servir `content/art/prototipo-camadas/` por HTTP e conferir.

**Limites conhecidos:** no retrato ampliado, corpo e cabelo ficam menos nítidos que o rosto (a cabeça tem só ~140 px); para retrato grande é preciso desenhar cabeças e cabelos maiores. O cabelo não se ajusta à largura da cabeça.

**Cor por código:** o app pinta cabelo (e depois olhos, pele, tecidos) mantendo luz e sombra. Cabelo preto clareia só em parte.
Regra para peças pintáveis: gerar em tom **claro e neutro** (cinza claro ou loiro claro) e deixar o app colorir.

**Custo observado:** no Pollo, os 22 créditos grátis acabaram com 6 imagens (várias em 2K). O ElevenLabs grátis tem limite baixo de imagens. Caminho grátis atual: Gemini do plano do usuário.

## Formatos
| Uso | Formato | Observação |
|---|---|---|
| Herói (camadas) | folha 16:9 com 4 corpos médios, 2K | vira 4 colunas de 680×1530 |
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

## Quantidades pedidas pelo usuário (25/12/2026) e o que já existe
| Item | Meta | Hoje |
|---|---|---|
| Tipos de corpo por raça | 20 | 20 formas prontas × 2 corpos × 7 raças, mais ajuste fino |
| Cabelos | 50 | 50 (cada um com 13 cores) |
| Olhos | 30 | 30 (desenhados por código) |
| Narizes | 30 | 30 (idem) |
| Bocas | 50 | 50 (idem) |
| Roupas iniciais por classe | 50 | 8 desenhos por classe × 21 cores (original + 20 acabamentos) = 168 combinações |
| Roupas por raça | 50 | 8 desenhos por raça × 21 cores = 168 combinações; as de classe também servem em todas |
| Armaduras de campanha | 1.000 | 60 desenhos × 21 cores = 1.260 combinações |
| Armas e objetos de mão | muitas | 96 armas (92 empunháveis) e 32 escudos, instrumentos e luzes, também com 20 acabamentos |
| Itens | tudo que a campanha usa | 128 |
| Monstros | idem | 107 |
| NPCs | idem | 54 |
| Cenas, cidades e mapas | idem | 27, 18 e 24 |
| Vozes balbuciadas | algumas | 8 (com tom e velocidade) |
| Sons | monstros e cidades | 107 criaturas, 23 ambientes e 17 ações, feitos por código |

As combinações são o mesmo desenho em outra cor, não desenhos novos.

## Biblioteca geral e campanhas
- `content/art/biblioteca/` (abrir `biblioteca/` no servidor local): tudo com busca, acabamentos e sons. A lista é `biblioteca.json`.
- Cenas de campanha nova: folha do tipo `palco` na fila (2x2), com uma imagem do elenco em anexo (exemplo: `folhas-gemini/base-elenco-mina.png`). NPCs vão desenhados no cenário e o terço esquerdo do chão fica livre para o herói; cena de luta vai sem inimigos.
- `content/art/campanhas/<campanha>.json` liga NPCs, inimigos, itens e cenas da campanha às imagens e ao ambiente sonoro.
- `content/art/sons/sons.js`: monstro novo = uma linha em `CRIATURAS`; lugar novo cai no ambiente pelo começo do id, em `LUGARES`.

Lote novo pela fila (o caminho mais rápido):
1. Escrever a folha em `content/art/folhas-gemini/fila/*.txt` e pegar o texto com `python3 tools/arte/fila.py pedido`.
2. `fila.py receber <folha> <imagem>` guarda e recorta; `biblioteca.py` e depois `catalogar.py` publicam.
3. Testes: `test_biblioteca.py`, `test_catalogar.py`, `test_recortar_folha.py` e `node tools/arte/test_sons.mjs`.

Plano combinado: desenhar poucos modelos e multiplicar por cor e enfeite. O básico vem no app e o resto desce com cada campanha.

## Como incluir peças novas (sem mexer no código)
1. Gerar a folha (PEDIDOS.md) e recortar com `tools/arte/recortar_folha.py`.
2. Criar `content/art/catalogo/pacotes/<nome>.json` (um por lote ou campanha) com uma linha por peça:
   `{"id", "nome", "tipo", "arquivo", "classes"?, "especies"?, "ganho"?, "cobre"?}`. O pacote também pode trazer `tipos` (camada nova,
   como capa ou capacete), `classes`, `especies` e `corpos`.
   `racas` marca o estilo de uma raça (filtro da aba Roupa), mas todas vestem; `especies` restringe o uso.
3. Rodar `python3 tools/arte/catalogar.py`: confere tudo, faz as miniaturas e gera `catalogo.json`. A peça aparece no criador.
- `ganho` clareia a tinta em peça escura (couro preto ~3, prata ~1,3). `cobre: true` esconde a regata sob roupa fechada.
- `id` nunca muda e opções do rosto (`rosto.js`) só entram no fim da lista: personagem salvo guarda essas referências.
- Folhas de cabelo precisam ser prateadas: cor quente no cabelo é tratada como resto de pele.

## Animação (content/art/animacoes)
- `figuras.json`: uma linha por monstro e NPC. `m` = altura em metros (até `topo`; chifre, asa ou arma erguida podem passar), `pe` = linha do chão, `tipo` = conjunto de movimentos, `ossos` = correntes de juntas, `olhos` = pálpebras, `sopro` = fogo, gelo, raio, veneno, acido ou sombra. Coordenadas em décimos da imagem. A malha estica a imagem inteira, com peso medido por dentro da silhueta, então não rasga.
- Alturas de referência: criança 1,15 a 1,2; goblin 1,1; anão 1,3 a 1,4; mulher 1,65; homem 1,75 a 1,85; ogro 3; dragão adulto 5,6 a 6,8.
- Marcas `junto` (braço colado no corpo), `cabo` (cajado inteiro num osso), `duas` (arma nas duas mãos) limitam o giro do braço.
- `cenarios.json`: o que se mexe em cada fundo, em % (a nota no arquivo explica os campos). Fundo novo sem linha fica parado e o teste acusa.
- Monstro, NPC ou fundo novo: por a imagem na biblioteca, acrescentar a linha, olhar `conferir("monstro", ["id"])` no console do provador e rodar o teste.
- `bonecos.json` (só herói e goblins, recortados à mão): esqueleto por desenho (a chave é o nome do arquivo na biblioteca). `movimentos.json`: poses por tipo de corpo. `animador.js`: desenha ao vivo (WebGL2).
- Espécie ou roupa nova do herói não precisa de nada: o criador leva as juntas para o corpo.
- Conferir em `/animacoes/` (porta 8791; `folha([...])` no console monta uma folha de quadros) e rodar `node tools/arte/test_animacoes.mjs`.
- O herói é espelhado durante a luta (`luta: true`), para a arma ficar do lado do inimigo e o braço não passar na frente do rosto. Fora da luta ele volta ao desenho normal. Letras ou símbolos na roupa aparecem invertidos na luta.
- Escudo tem osso próprio (`escudo`), arco usa o movimento `tiro`, e `vira` faz o herói dar as costas (fuga). Pedaço solto do recorte com menos de 10% da peça é descartado sozinho.

### Fala, chão, arma e sopro (26/12/2026)
- **Fala:** não desenhar boca por cima do rosto. Quem fala ganha balão com rabiscos, mexe cabeça e braços e faz ruído (`vozes.js`); o texto fica embaixo da cena. Em `campanhas/<campanha>.json`, `fala` na cena diz quem fala e `vozes` dá a voz.
- **Chão:** `animacoes/palcos.json` tem, por fundo, horizonte, luz e `chao` (polígonos em % onde dá para pisar). `Animador.distribuir` põe os pés só ali e tira o tamanho da distância. Fundo sem chão livre usa `perto` (da cintura para cima); fundo com água usa `agua` (metros de fundura).
- **Mão:** objeto na mão ganha punho fechado por código (`fecharMao` em `criador.js`), na cor da pele ou da luva.
- **Sopro:** desenho de monstro vem sem fogo na boca; se vier, limpar com `tools/arte/sem_sopro.py`. O efeito sai só em `golpe({ sopro: true })`.
