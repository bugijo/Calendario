#!/usr/bin/env bash
# Jogo no navegador com o Mestre de IA (modelos grátis do OpenRouter).
# A chave fica fora do repositório: OPENROUTER_API_KEY, ou o arquivo em CHAVE_OPENROUTER.
set -euo pipefail
cd "$(dirname "$0")/.."
arquivo="${CHAVE_OPENROUTER:-$HOME/Documentos/cofre-claude/openrouter.txt}"
if [ -z "${OPENROUTER_API_KEY:-}" ]; then
  OPENROUTER_API_KEY=$(grep -oEm1 'sk-or-[A-Za-z0-9_-]+' "$arquivo") || { echo "Não achei a chave do OpenRouter em $arquivo" >&2; exit 1; }
fi
export OPENROUTER_API_KEY SAVES_DIR="${SAVES_DIR:-.saves}"
node --import tsx packages/backend/src/main.ts & servidor=$!
# A tela não precisa da chave.
env -u OPENROUTER_API_KEY PORT="${PORTA_TELA:-8788}" python3 web/dev-proxy.py & tela=$!
trap 'kill $servidor $tela 2>/dev/null || true' EXIT
echo "Abra http://127.0.0.1:${PORTA_TELA:-8788}  (Ctrl+C encerra)"
wait -n
