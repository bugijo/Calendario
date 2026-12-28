#!/usr/bin/env bash
# Jogo no navegador com o Mestre de IA (modelos grátis do OpenRouter).
# A chave fica fora do repositório: OPENROUTER_API_KEY, ou o arquivo em CHAVE_OPENROUTER.
set -euo pipefail
cd "$(dirname "$0")/.."
# Terminal que não carrega o nvm: usa o Node mais novo instalado por ele.
if ! command -v node >/dev/null; then
  recente=$(ls -d "${NVM_DIR:-$HOME/.nvm}"/versions/node/*/bin 2>/dev/null | sort -V | tail -1)
  [ -n "$recente" ] || { echo "Não achei o Node. Instale com o nvm." >&2; exit 1; }
  PATH="$recente:$PATH"
fi
arquivo="${CHAVE_OPENROUTER:-$HOME/Documentos/cofre-claude/openrouter.txt}"
if [ -z "${OPENROUTER_API_KEY:-}" ]; then
  OPENROUTER_API_KEY=$(grep -oEm1 'sk-or-[A-Za-z0-9_-]+' "$arquivo") || { echo "Não achei a chave do OpenRouter em $arquivo" >&2; exit 1; }
fi
# Reserva: IA no próprio computador, se estiver baixada (docs/IA-LOCAL.md). SEM_IA_LOCAL=1 não liga.
pasta="${IA_LOCAL_PASTA:-$HOME/.local/share/mestre-ia}"; programa="$pasta/llama/llama-b13735/llama-server"; modelo="$pasta/gemma/gemma-4-E4B-it-Q4_K_M.gguf"; ia=""
if [ -z "${SEM_IA_LOCAL:-}" ] && [ -x "$programa" ] && [ -f "$modelo" ]; then
  env -u OPENROUTER_API_KEY "$programa" -m "$modelo" --host 127.0.0.1 --port 8796 -c 4096 -np 1 -fa on --reasoning-budget 0 --offline >/dev/null 2>&1 & ia=$!
  export IA_LOCAL_URL=http://127.0.0.1:8796
  echo "IA local ligando (reserva)."
fi
export OPENROUTER_API_KEY SAVES_DIR="${SAVES_DIR:-.saves}"
node --import tsx packages/backend/src/main.ts & servidor=$!
# A tela não precisa da chave.
env -u OPENROUTER_API_KEY PORT="${PORTA_TELA:-8788}" python3 web/dev-proxy.py & tela=$!
trap 'kill $servidor $tela $ia 2>/dev/null || true' EXIT
echo "Abra http://127.0.0.1:${PORTA_TELA:-8788}  (Ctrl+C encerra)"
wait -n $servidor $tela
