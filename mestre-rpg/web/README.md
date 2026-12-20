# Front de teste (web/)

Página estática em HTML + CSS + JS puro. Sem build e sem instalação.

## Como abrir

1. Backend (na raiz do repositório):
   `PORT=8799 HOST=127.0.0.1 npm run servidor`
2. Front, com o proxy de desenvolvimento (só biblioteca padrão do Python):
   `API_URL=http://127.0.0.1:8799 PORT=8788 python3 web/dev-proxy.py`
3. Abra `http://127.0.0.1:8788/` e informe um identificador de teste (3 a 64 letras, números, `_` ou `-`).

Atalho para testes: `http://127.0.0.1:8788/?uid=seu-id`.

## Por que o proxy

O backend não envia cabeçalhos CORS, e o navegador bloqueia a chamada se a página e a API estiverem em portas diferentes. O `dev-proxy.py` serve `web/` e encaminha `/api/*`, então tudo fica na mesma origem.
`python3 -m http.server` sozinho carrega a página, mas as chamadas à API falham por CORS.

## Limites conhecidos

- Identificação por `x-user-id` digitado: só desenvolvimento, qualquer um pode usar o id de outro.
- Combate: a API não tem rota para ações de combate (`combatAction` existe no motor, sem HTTP). A tela mostra o aviso e a partida fica parada.
- Imagens: só placeholders com a proporção do guia (16:9 para cenas). Os caminhos reais ficam em `content/art/manifesto.json`.
- Sem animações.
- Campanha fixa: `a-mina-silenciosa`. Classes e raças grátis fixas no `app.js`.
