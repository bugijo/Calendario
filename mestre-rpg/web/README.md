# Front de teste (web/)

Página estática em HTML + CSS + JS puro. Sem build e sem instalação.

## Como abrir

Na raiz de `mestre-rpg`: `npm run jogo`. Abra `http://127.0.0.1:8788/` e informe um identificador de teste (3 a 64 letras, números, `_` ou `-`).
O comando sobe o servidor (8787, partidas em `.saves/`) e a página (8788). Ctrl+C para os dois. Precisa de Python 3 e Node.

Atalho para testes: `http://127.0.0.1:8788/?uid=seu-id`.

## Por que o proxy

O backend não envia cabeçalhos CORS, e o navegador bloqueia a chamada se a página e a API estiverem em portas diferentes. O `dev-proxy.py` serve `web/`, a arte em `/arte/` (`content/art`) e encaminha `/api/*`, então tudo fica na mesma origem.
`python3 -m http.server` sozinho carrega a página, mas as chamadas à API falham por CORS.

## Limites conhecidos

- Identificação por `x-user-id` digitado: só desenvolvimento, qualquer um pode usar o id de outro.
- Campanha fixa: `a-mina-silenciosa`. Classes e raças grátis fixas no `app.js` (as premium aparecem com cadeado no criador).
- Publicação: ainda não há servidor de produção para `web/`; quem publicar precisa servir `content/art` em `/arte/`.

## Imagens, sons e criador

- **Criador:** a tela de criação abre `content/art/prototipo-camadas/?modo=jogo`. As armaduras de campanha ficam de fora.
- **Visual do herói:** o servidor guarda só as escolhas (`hero.aparencia`); o navegador desenha e guarda a foto em cache. Partida antiga usa o visual básico da raça e classe.
- **Cenas:** `content/art/campanhas/<campanha>.json` diz a imagem, o som, o mapa e as pessoas de cada cena. Mudar a arte de uma cena é mudar esse arquivo.
- **Encaixe das figuras:** `animacoes/palcos.json` diz, por imagem, o horizonte, o chão livre (polígonos em %) e as cores da luz. `Animador.distribuir` põe os pés de cada um no chão livre e tira o tamanho da perspectiva e da altura real (`metros`). Sem WebGL2, as figuras ficam paradas, com sombra e luz em CSS (`.boneco`).
- **Fala:** `fala` na cena diz quem fala; aparece um balão e um ruído (`vozes`), e o texto se lê embaixo.
- **Armas, escudos e itens na luta:** a ficha mostra o ataque; o combate mostra fraquezas, efeitos ativos e um botão por item usável. Tudo vem do servidor (`view.ataque`, `view.inventario`, `view.combat.itens`); item sem arte na campanha usa o desenho do acervo com o mesmo id. O criador lê `content/art/catalogo/regras.json`.
- **Armaduras de campanha:** item da campanha com `veste` (id da roupa no catálogo) e `defesa`. Quem tem o item pode vestir pelo botão ao lado dele ou em Trocar roupa (fora de combate). O servidor confere a posse por `content/armaduras-campanha.json`, gerado por `tools/arte/biblioteca.py`.
- **Sons:** `content/art/sons/sons.js`. A tabela que liga cada acontecimento a um som está em `somDoEvento` no `app.js`.

## Animação
- Fundo vivo, gestos e falas: `cenario()` e `mostrarFala()` em `app.js`; texto com travessão faz o NPC da cena falar.
- Altura das figuras: `animacoes/figuras.json`. `metros` na arte da campanha só serve para mudar a de alguém.
- O motor manda cada golpe em dados (`lance` no evento); `mostrarEventos` mostra dado e golpe, um por um, antes de escrever o resultado. Tocar na cena acelera.
- Sem WebGL2, ou se algo falhar, as figuras ficam paradas como antes. Com "reduzir movimento" ligado no aparelho, também não anima.
